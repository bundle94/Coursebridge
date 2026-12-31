using System.Text;
using System.Text.Json.Serialization;
using CourseBridge.Api.Auth;
using CourseBridge.Api.Configuration;
using CourseBridge.Api.Controllers;
using CourseBridge.Api.Hubs;
using Amazon.Runtime;
using Amazon.S3;
using CourseBridge.Api.Services;
using CourseBridge.Infrastructure.Persistence;
using CourseBridge.Infrastructure.Security;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.StaticFiles;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;
using Microsoft.OpenApi.Models;

var builder = WebApplication.CreateBuilder(args);

// ---------------------------------------------------------------- options
builder.Services.Configure<JwtOptions>(builder.Configuration.GetSection(JwtOptions.SectionName));
builder.Services.Configure<SmtpOptions>(builder.Configuration.GetSection(SmtpOptions.SectionName));

var jwt = builder.Configuration.GetSection(JwtOptions.SectionName).Get<JwtOptions>() ?? new JwtOptions();
if (string.IsNullOrWhiteSpace(jwt.Signingkey) || jwt.Signingkey.Length < 32)
{
    if (builder.Environment.IsDevelopment())
        jwt.Signingkey = "coursebridge-development-signing-key-change-me";
    else
        throw new InvalidOperationException("Jwt:Signingkey must be set to at least 32 characters.");
}

// ---------------------------------------------------------------- data
builder.Services.AddDbContext<CourseBridgeDbContext>(options =>
    options.UseNpgsql(Postgres.Normalise(builder.Configuration.GetConnectionString("Postgres"))));

// ---------------------------------------------------------------- services
builder.Services.AddScoped<IPasswordHasher, BCryptPasswordHasher>();
builder.Services.AddSingleton<ITokenService, TokenService>();
builder.Services.AddScoped<AccessService>();
builder.Services.AddScoped<PlanService>();
builder.Services.AddScoped<PreferenceService>();
builder.Services.AddScoped<NotificationMailer>();
builder.Services.AddScoped<Notifier>();
builder.Services.AddSingleton<ChatPresence>();
builder.Services.AddScoped<CourseBridge.Api.Configuration.PermissionMatrix>();
builder.Services.AddScoped<CourseBridge.Api.Configuration.PlatformSettings>();
builder.Services.AddScoped<CourseBridge.Api.Configuration.ConfigAuditLog>();
builder.Services.AddMemoryCache();
builder.Services.AddScoped<ChatAccess>();
builder.Services.AddScoped<LiveClassAccess>();
builder.Services.AddSingleton<LiveClassPresence>();
// Uploads go to local disk unless an S3-compatible store is configured. The interface is
// the only thing the controllers know about, so switching is configuration, not code.
var storageOptions = builder.Configuration.GetSection(StorageOptions.Section).Get<StorageOptions>()
                     ?? new StorageOptions();
builder.Services.AddSingleton(storageOptions);

if (storageOptions.UsesS3)
{
    if (string.IsNullOrWhiteSpace(storageOptions.ServiceUrl)
        || string.IsNullOrWhiteSpace(storageOptions.PublicBaseUrl)
        || string.IsNullOrWhiteSpace(storageOptions.AccessKey))
    {
        // Falling back silently would mean uploads quietly landing on a disk that a
        // container rebuild throws away.
        throw new InvalidOperationException(
            "Storage:Provider is S3 but ServiceUrl, PublicBaseUrl or AccessKey is missing.");
    }

    // Presigned URLs must be SigV4. The SDK still emits the old SigV2 form by default for
    // some endpoints, and Garage rejects those outright - the link would simply 403.
    Amazon.AWSConfigsS3.UseSignatureVersion4 = true;

    var overHttp = storageOptions.ServiceUrl.StartsWith("http://", StringComparison.OrdinalIgnoreCase);

    builder.Services.AddSingleton<IAmazonS3>(_ => new AmazonS3Client(
        new BasicAWSCredentials(storageOptions.AccessKey, storageOptions.SecretKey),
        new AmazonS3Config
        {
            ServiceURL = storageOptions.ServiceUrl,
            ForcePathStyle = storageOptions.ForcePathStyle,
            AuthenticationRegion = storageOptions.Region,
            // Without this a signed URL comes back as https against a plain-HTTP store,
            // and the browser cannot even connect.
            UseHttp = overHttp,
        }));

    builder.Services.AddSingleton<IFileStorage, S3FileStorage>();
}
else
{
    builder.Services.AddSingleton<IFileStorage, LocalFileStorage>();

    // Repairs videos already on disk. With S3 there is nothing local to walk; objects
    // uploaded before the remux existed would need a one-off migration instead.
    builder.Services.AddHostedService<VideoFastStartSweeper>();
}

// Closes live classes whose scheduled end has passed.
builder.Services.Configure<TurnOptions>(builder.Configuration.GetSection(TurnOptions.SectionName));
builder.Services.AddSingleton<IceServers>();
builder.Services.AddScoped<Discounts>();
builder.Services.AddScoped<Enrolments>();
builder.Services.Configure<StripeOptions>(builder.Configuration.GetSection(StripeOptions.SectionName));
builder.Services.AddHostedService<LiveClassSweeper>();

// Speech recognition for lesson videos. The worker runs regardless of configuration and
// does nothing until both the admin toggle and a provider key are present, so turning the
// feature on is a settings change rather than a deploy.
builder.Services.Configure<TranscriptionOptions>(
    builder.Configuration.GetSection(TranscriptionOptions.SectionName));
builder.Services.AddHttpClient<DeepgramTranscriber>(client =>
{
    // Recognition is roughly real-time-over-ten, but a long video on a slow fetch can
    // still take minutes; the default 100 seconds would cut most lessons short.
    client.Timeout = TimeSpan.FromMinutes(15);
});
builder.Services.AddHostedService<TranscriptionSweeper>();

var smtp = builder.Configuration.GetSection(SmtpOptions.SectionName).Get<SmtpOptions>();
if (smtp?.Enabled == true)
    builder.Services.AddScoped<IEmailSender, SmtpEmailSender>();
else
    builder.Services.AddScoped<IEmailSender, LoggingEmailSender>();

// ---------------------------------------------------------------- auth
builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
    .AddJwtBearer(options =>
    {
        options.TokenValidationParameters = new TokenValidationParameters
        {
            ValidateIssuer = true,
            ValidateAudience = true,
            ValidateLifetime = true,
            ValidateIssuerSigningKey = true,
            ValidIssuer = jwt.Issuer,
            ValidAudience = jwt.Audience,
            IssuerSigningKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(jwt.Signingkey)),
            ClockSkew = TimeSpan.FromSeconds(30)
        };

        // SignalR's WebSocket transport cannot set an Authorization header, so the token
        // arrives as a query string parameter on hub requests.
        options.Events = new JwtBearerEvents
        {
            OnMessageReceived = context =>
            {
                var accessToken = context.Request.Query["access_token"];
                var path = context.HttpContext.Request.Path;
                if (!string.IsNullOrEmpty(accessToken) && path.StartsWithSegments("/hubs"))
                    context.Token = accessToken;
                return Task.CompletedTask;
            }
        };
    });

builder.Services.AddAuthorization();
builder.Services.AddSingleton<IAuthorizationPolicyProvider, PermissionPolicyProvider>();
builder.Services.AddSingleton<IAuthorizationHandler, PermissionHandler>();

// ---------------------------------------------------------------- web
// Enums travel as their names, not their ordinals, so the TypeScript client can use
// string unions and a reordered enum never silently changes the wire format.
builder.Services.AddControllers()
    .AddJsonOptions(o => o.JsonSerializerOptions.Converters.Add(new JsonStringEnumConverter()));

builder.Services
    .AddSignalR(o => o.EnableDetailedErrors = builder.Environment.IsDevelopment())
    .AddJsonProtocol(o => o.PayloadSerializerOptions.Converters.Add(new JsonStringEnumConverter()));
builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen(c =>
{
    c.SwaggerDoc("v1", new OpenApiInfo { Title = "CourseBridge API", Version = "v1" });
    c.AddSecurityDefinition("Bearer", new OpenApiSecurityScheme
    {
        Name = "Authorization",
        Type = SecuritySchemeType.Http,
        Scheme = "bearer",
        BearerFormat = "JWT",
        In = ParameterLocation.Header
    });
    c.AddSecurityRequirement(new OpenApiSecurityRequirement
    {
        [new OpenApiSecurityScheme { Reference = new OpenApiReference { Type = ReferenceType.SecurityScheme, Id = "Bearer" } }] = []
    });
});

var corsOrigins = builder.Configuration.GetSection("Cors:Origins").Get<string[]>()
                  ?? ["http://localhost:5173"];

builder.Services.AddCors(options => options.AddDefaultPolicy(policy =>
{
    policy.AllowAnyHeader()
          .AllowAnyMethod()
          .AllowCredentials();   // required for the refresh-token cookie

    if (builder.Environment.IsDevelopment())
    {
        // Any loopback port, so the Vite server can move off 5173 without breaking auth.
        policy.SetIsOriginAllowed(origin =>
            Uri.TryCreate(origin, UriKind.Absolute, out var uri) && uri.IsLoopback);
    }
    else
    {
        policy.WithOrigins(corsOrigins);
    }
}));

var app = builder.Build();

// ---------------------------------------------------------------- pipeline
if (app.Environment.IsDevelopment())
{
    app.UseSwagger();
    app.UseSwaggerUI(c => c.SwaggerEndpoint("/swagger/v1/swagger.json", "CourseBridge API v1"));
}
else
{
    app.UseHttpsRedirection();
}

Directory.CreateDirectory(Path.Combine(app.Environment.ContentRootPath, "wwwroot", "uploads"));

// CORS before the static files, not after. Static files short-circuit the pipeline and
// write their response there and then, so anything registered later never sees them -
// which left uploaded PDFs with no Access-Control-Allow-Origin. A plain <a href> was
// fine, because a navigation is not a cross-origin read, but the in-page reader fetches
// the bytes and the browser blocked it.
app.UseCors();

// Static files refuse anything whose extension they cannot name a type for, so a .vtt
// subtitle track 404s out of the box. Mapped explicitly rather than by switching on
// ServeUnknownFileTypes, which would hand out every other unrecognised file too.
var contentTypes = new FileExtensionContentTypeProvider();
contentTypes.Mappings[".vtt"] = "text/vtt";
app.UseStaticFiles(new StaticFileOptions { ContentTypeProvider = contentTypes });
app.UseAuthentication();
app.UseAuthorization();

app.MapControllers();
app.MapHub<ChatHub>("/hubs/chat");
app.MapHub<LiveClassHub>("/hubs/live-class");
app.MapGet("/health", () => Results.Ok(new { status = "ok", at = DateTimeOffset.UtcNow }));

// Apply migrations on start-up, and seed demo data - but these are two decisions, not
// one. A deployment wants the schema brought up to date; it emphatically does not want
// seven demo accounts with a published password, one of them an administrator, appearing
// in an empty production database on first boot.
var migrateOnStartup =
    app.Environment.IsDevelopment() || app.Configuration.GetValue<bool>("Database:MigrateOnStartup");
var seedDemoData =
    app.Configuration.GetValue("Database:SeedDemoData", app.Environment.IsDevelopment());

if (migrateOnStartup)
{
    using var scope = app.Services.CreateScope();
    var db = scope.ServiceProvider.GetRequiredService<CourseBridgeDbContext>();
    var logger = scope.ServiceProvider.GetRequiredService<ILogger<Program>>();
    try
    {
        await db.Database.MigrateAsync();

        if (seedDemoData)
        {
            await DemoSeeder.SeedAsync(db, scope.ServiceProvider.GetRequiredService<IPasswordHasher>(), logger);
        }
    }
    catch (Exception ex)
    {
        logger.LogError(ex, "Database migration or seeding failed. Is Postgres running?");
    }
}

app.Run();

public partial class Program;
