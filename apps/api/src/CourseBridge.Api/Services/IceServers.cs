using System.Security.Cryptography;
using System.Text;

namespace CourseBridge.Api.Services;

public class TurnOptions
{
    public const string SectionName = "Turn";

    /// <summary>
    /// TURN endpoints, for example turn:turn.example.com:3478 and
    /// turns:turn.example.com:5349. Empty means STUN only, which is enough for most
    /// home networks and fails behind symmetric NAT or a strict firewall.
    /// </summary>
    public string[] Urls { get; set; } = [];

    /// <summary>
    /// Shared secret for time-limited credentials (coturn's `static-auth-secret`).
    /// Preferred over a fixed username and password: the credentials this mints stop
    /// working on their own, so one lifted out of a browser is worth very little.
    /// </summary>
    public string Secret { get; set; } = string.Empty;

    /// <summary>How long a minted credential lasts. Comfortably longer than a call.</summary>
    public int CredentialTtlMinutes { get; set; } = 120;

    /// <summary>
    /// A fixed username and password, for a TURN server that cannot do shared-secret
    /// auth. Used only when <see cref="Secret"/> is empty.
    /// </summary>
    public string Username { get; set; } = string.Empty;
    public string Credential { get; set; } = string.Empty;

    public bool Configured => Urls.Length > 0 && (!string.IsNullOrWhiteSpace(Secret)
                                                  || !string.IsNullOrWhiteSpace(Username));
}

public record IceServerDto(string[] Urls, string? Username = null, string? Credential = null);

/// <summary>
/// Builds the ICE server list a browser needs to negotiate a call.
///
/// Served rather than baked into the bundle because TURN relays the media itself: a
/// credential anyone can read out of the JavaScript is an open relay on someone else's
/// bandwidth. Where the server supports it, the credential is also short-lived.
/// </summary>
public class IceServers(Microsoft.Extensions.Options.IOptions<TurnOptions> options)
{
    private readonly TurnOptions _turn = options.Value;

    /// <summary>
    /// Public STUN, which only tells a peer its own public address. No credential, no
    /// traffic through anybody's server, so these are safe to hand to anyone.
    /// </summary>
    private static readonly string[] StunUrls =
        ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"];

    public IReadOnlyList<IceServerDto> For(Guid userId)
    {
        var servers = new List<IceServerDto> { new(StunUrls) };

        if (!_turn.Configured) return servers;

        if (!string.IsNullOrWhiteSpace(_turn.Secret))
        {
            // The TURN REST scheme: the username is an expiry timestamp, and the
            // password is its HMAC. The TURN server recomputes the same HMAC from the
            // shared secret, so nothing has to be stored or looked up on either side.
            var expires = DateTimeOffset.UtcNow.AddMinutes(_turn.CredentialTtlMinutes).ToUnixTimeSeconds();
            var username = $"{expires}:{userId}";

            using var hmac = new HMACSHA1(Encoding.UTF8.GetBytes(_turn.Secret));
            var credential = Convert.ToBase64String(hmac.ComputeHash(Encoding.UTF8.GetBytes(username)));

            servers.Add(new IceServerDto(_turn.Urls, username, credential));
        }
        else
        {
            servers.Add(new IceServerDto(_turn.Urls, _turn.Username, _turn.Credential));
        }

        return servers;
    }
}
