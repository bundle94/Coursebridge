using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using CourseBridge.Domain.Entities;
using CourseBridge.Domain.Enums;
using Microsoft.Extensions.Options;
using Microsoft.IdentityModel.Tokens;

namespace CourseBridge.Api.Auth;

public record IssuedTokens(string AccessToken, DateTimeOffset AccessTokenExpiresAt, string RefreshToken, DateTimeOffset RefreshTokenExpiresAt);

public interface ITokenService
{
    string CreateAccessToken(User user, SubscriptionTier tier, IEnumerable<Permission> permissions, out DateTimeOffset expiresAt);
    (string Token, string Hash) CreateRefreshToken();
    string HashRefreshToken(string token);
    TimeSpan RefreshLifetime(bool persistent);
}

public class TokenService(IOptions<JwtOptions> options) : ITokenService
{
    private readonly JwtOptions _opt = options.Value;

    public string CreateAccessToken(User user, SubscriptionTier tier, IEnumerable<Permission> permissions, out DateTimeOffset expiresAt)
    {
        expiresAt = DateTimeOffset.UtcNow.AddMinutes(_opt.AccessTokenMinutes);

        var claims = new List<Claim>
        {
            new(JwtRegisteredClaimNames.Sub, user.Id.ToString()),
            new(JwtRegisteredClaimNames.Email, user.Email),
            new(JwtRegisteredClaimNames.Jti, Guid.NewGuid().ToString()),
            new(ClaimTypes.NameIdentifier, user.Id.ToString()),
            new(ClaimTypes.Name, user.FullName),
            new(ClaimTypes.Role, user.Role.ToString()),
            new(CourseBridgeClaims.Tier, tier.ToString())
        };
        claims.AddRange(permissions.Select(p => new Claim(CourseBridgeClaims.Permission, p.ToString())));

        var key = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(_opt.Signingkey));
        var token = new JwtSecurityToken(
            issuer: _opt.Issuer,
            audience: _opt.Audience,
            claims: claims,
            notBefore: DateTime.UtcNow,
            expires: expiresAt.UtcDateTime,
            signingCredentials: new SigningCredentials(key, SecurityAlgorithms.HmacSha256));

        return new JwtSecurityTokenHandler().WriteToken(token);
    }

    public (string Token, string Hash) CreateRefreshToken()
    {
        var raw = RandomNumberGenerator.GetBytes(48);
        var token = Convert.ToBase64String(raw).Replace("+", "-").Replace("/", "_").TrimEnd('=');
        return (token, HashRefreshToken(token));
    }

    public string HashRefreshToken(string token) =>
        Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(token)));

    public TimeSpan RefreshLifetime(bool persistent) =>
        TimeSpan.FromDays(persistent ? _opt.PersistentRefreshTokenDays : _opt.RefreshTokenDays);
}

public static class CourseBridgeClaims
{
    public const string Permission = "cb:perm";
    public const string Tier = "cb:tier";
}
