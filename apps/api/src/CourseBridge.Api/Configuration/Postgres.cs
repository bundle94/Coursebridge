using Npgsql;

namespace CourseBridge.Api.Configuration;

/// <summary>
/// Accepts a connection string in either shape.
///
/// Managed hosts - Render, Heroku, Fly, Supabase - hand out a URI
/// (<c>postgresql://user:pass@host:5432/db</c>). Npgsql parses only the key/value form and
/// throws "Format of the initialization string does not conform to specification" on a URI,
/// which means the deployment dies on its first boot with an error that says nothing about
/// the actual cause. Converting here lets the same build take either.
/// </summary>
public static class Postgres
{
    /// <summary>
    /// A pool far smaller than Npgsql's default of 100. A small managed Postgres allows
    /// only a few dozen connections in total, and a single instance claiming 100 of them
    /// leaves nothing for migrations, psql, or a second instance during a deploy.
    /// </summary>
    private const int MaxPoolSize = 20;

    public static string Normalise(string? raw)
    {
        if (string.IsNullOrWhiteSpace(raw))
            throw new InvalidOperationException("ConnectionStrings:Postgres is not set.");

        var builder = raw.StartsWith("postgres://", StringComparison.OrdinalIgnoreCase)
                   || raw.StartsWith("postgresql://", StringComparison.OrdinalIgnoreCase)
            ? FromUri(raw)
            : new NpgsqlConnectionStringBuilder(raw);

        if (builder.MaxPoolSize > MaxPoolSize) builder.MaxPoolSize = MaxPoolSize;

        return builder.ConnectionString;
    }

    private static NpgsqlConnectionStringBuilder FromUri(string uri)
    {
        var parsed = new Uri(uri);
        var credentials = parsed.UserInfo.Split(':', 2);

        var builder = new NpgsqlConnectionStringBuilder
        {
            Host = parsed.Host,
            Port = parsed.IsDefaultPort ? 5432 : parsed.Port,
            Database = parsed.AbsolutePath.TrimStart('/'),
            Username = Uri.UnescapeDataString(credentials[0]),
            Password = credentials.Length > 1 ? Uri.UnescapeDataString(credentials[1]) : "",

            // Prefer, not Require. Every managed provider offers TLS and this negotiates
            // it with them; pinning Require instead would break the same build against a
            // local Postgres with TLS off, which is how a developer reproduces a
            // production connection string. Pass ?sslmode=require in the URI to insist.
            SslMode = SslMode.Prefer,

            // Provider certificates are issued by their own authority, not a public one,
            // so a bare container has nothing to validate the chain against.
            TrustServerCertificate = true,
        };

        // Anything the URI states explicitly wins over the defaults above.
        var sslmode = parsed.Query.TrimStart('?')
            .Split('&', StringSplitOptions.RemoveEmptyEntries)
            .Select(pair => pair.Split('=', 2))
            .Where(pair => pair.Length == 2 && pair[0].Equals("sslmode", StringComparison.OrdinalIgnoreCase))
            .Select(pair => pair[1])
            .FirstOrDefault();

        if (Enum.TryParse<SslMode>(sslmode, ignoreCase: true, out var requested))
            builder.SslMode = requested;

        return builder;
    }
}
