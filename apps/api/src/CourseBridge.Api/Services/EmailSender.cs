using MailKit;
using MailKit.Net.Smtp;
using MailKit.Security;
using MimeKit;

namespace CourseBridge.Api.Services;

public class SmtpOptions
{
    public const string SectionName = "Smtp";
    public bool Enabled { get; set; }
    public string Host { get; set; } = "localhost";
    public int Port { get; set; } = 587;
    public string? Username { get; set; }
    public string? Password { get; set; }
    public string FromAddress { get; set; } = "no-reply@coursebridge.app";
    public string FromName { get; set; } = "CourseBridge";
}

public interface IEmailSender
{
    Task SendAsync(string to, string subject, string htmlBody, CancellationToken ct = default);
}

/// <summary>
/// Writes the email to the application log instead of sending it. Used when SMTP is
/// disabled so the OTP flow is fully exercisable in development.
/// </summary>
public class LoggingEmailSender(ILogger<LoggingEmailSender> logger) : IEmailSender
{
    public Task SendAsync(string to, string subject, string htmlBody, CancellationToken ct = default)
    {
        logger.LogInformation("--- DEV EMAIL ---\nTo: {To}\nSubject: {Subject}\n{Body}\n-----------------",
            to, subject, StripTags(htmlBody));
        return Task.CompletedTask;
    }

    private static string StripTags(string html) =>
        System.Text.RegularExpressions.Regex.Replace(html, "<.*?>", " ")
            .Replace("&nbsp;", " ").Trim();
}

public class SmtpEmailSender(Microsoft.Extensions.Options.IOptions<SmtpOptions> options) : IEmailSender
{
    private readonly SmtpOptions _opt = options.Value;

    public async Task SendAsync(string to, string subject, string htmlBody, CancellationToken ct = default)
    {
        var message = new MimeMessage();
        message.From.Add(new MailboxAddress(_opt.FromName, _opt.FromAddress));
        message.To.Add(MailboxAddress.Parse(to));
        message.Subject = subject;
        message.Body = new BodyBuilder { HtmlBody = htmlBody }.ToMessageBody();

        using var client = new SmtpClient();
        await client.ConnectAsync(_opt.Host, _opt.Port, SecureSocketOptions.StartTlsWhenAvailable, ct);
        if (!string.IsNullOrWhiteSpace(_opt.Username))
            await client.AuthenticateAsync(_opt.Username, _opt.Password ?? string.Empty, ct);
        await client.SendAsync(new SendRequest(message), ct);
        await client.DisconnectAsync(true, ct);
    }
}

public static class EmailTemplates
{
    private static string Shell(string heading, string body, string? code = null) => $"""
        <div style="font-family:ui-sans-serif,system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:#F6F7F5;padding:32px">
          <div style="max-width:480px;margin:0 auto;background:#fff;border-radius:16px;padding:32px;border:1px solid #E3E6E1">
            <p style="margin:0 0 4px;font-size:13px;letter-spacing:.08em;text-transform:uppercase;color:#6B7280">CourseBridge</p>
            <h1 style="margin:0 0 16px;font-size:22px;color:#14343B">{heading}</h1>
            <div style="margin:0 0 24px;color:#4B5563;line-height:1.6">{body}</div>
            {(code is null ? "" : $"""<div style="font-size:34px;font-weight:700;letter-spacing:.3em;color:#0F766E;background:#F0FAF8;border:1px solid #CCE9E4;border-radius:12px;padding:18px;text-align:center">{code}</div>""")}
          </div>
        </div>
        """;

    public static string EmailChange(string code) => Shell(
        "Confirm your new email",
        "<p>Enter this code in CourseBridge to finish moving your account to this address. "
        + "It expires in 10 minutes. Until you do, your old address keeps working.</p>",
        code);

    public static string PasswordReset(string code) => Shell(
        "Reset your password",
        "<p>Use this code to set a new CourseBridge password. It expires in 10 minutes.</p>"
        + "<p>If you did not ask to reset it, ignore this email - nothing has changed.</p>",
        code);

    public static string PasswordChanged(string name) => Shell(
        "Your password was changed",
        $"<p>Hello {name},</p><p>The password on your CourseBridge account was just changed. "
        + "If that was not you, reset it immediately and review your active sessions.</p>");

    public static string CourseDecision(string courseTitle, string decision, string? note) => Shell(
        $"Your course was {decision}",
        $"<p><strong>{courseTitle}</strong> has been reviewed.</p>"
        + (string.IsNullOrWhiteSpace(note) ? "" : $"<p style=\"padding:12px;background:#FDF6EC;border-radius:8px\">{note}</p>")
        + "<p>Open the creator studio to see the full feedback.</p>");

    public static string NewCourseReview(string courseTitle, int rating, string? body) => Shell(
        "A new review on your course",
        $"<p><strong>{courseTitle}</strong> received {rating} out of 5 stars.</p>"
        + (string.IsNullOrWhiteSpace(body) ? "" : $"<p style=\"padding:12px;background:#F0FAF8;border-radius:8px\">{body}</p>"));

    public static string LiveClassScheduled(string courseTitle, string classTitle, string when) => Shell(
        "A new online class",
        $"<p><strong>{classTitle}</strong> has been scheduled for <strong>{courseTitle}</strong>.</p>"
        + $"<p>It starts {when}.</p>");

    public static string NewMessage(string senderName, Guid threadId) => Shell(
        "You have a message",
        $"<p><strong>{senderName}</strong> sent you a message on CourseBridge.</p>"
        + "<p>Open Messages in the app to read and reply.</p>"
        + $"<p style=\"color:#6B7280;font-size:13px\">Conversation {threadId}</p>");

    public static string Otp(string code) => $"""
        <div style="font-family:ui-sans-serif,system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:#F6F7F5;padding:32px">
          <div style="max-width:480px;margin:0 auto;background:#fff;border-radius:16px;padding:32px;border:1px solid #E3E6E1">
            <p style="margin:0 0 4px;font-size:13px;letter-spacing:.08em;text-transform:uppercase;color:#6B7280">CourseBridge</p>
            <h1 style="margin:0 0 16px;font-size:22px;color:#14343B">Confirm your email</h1>
            <p style="margin:0 0 24px;color:#4B5563;line-height:1.6">
              Use the code below to finish creating your account. It expires in 10 minutes.
            </p>
            <div style="font-size:34px;font-weight:700;letter-spacing:.3em;color:#0F766E;background:#F0FAF8;
                        border:1px solid #CCE9E4;border-radius:12px;padding:18px;text-align:center">{code}</div>
            <p style="margin:24px 0 0;color:#9CA3AF;font-size:13px">
              If you did not request this, you can safely ignore the email.
            </p>
          </div>
        </div>
        """;
}
