using System.Security.Claims;
using CourseBridge.Domain.Enums;
using Microsoft.AspNetCore.Authorization;

namespace CourseBridge.Api.Auth;

public class PermissionRequirement(Permission permission) : IAuthorizationRequirement
{
    public Permission Permission { get; } = permission;
}

public class PermissionHandler : AuthorizationHandler<PermissionRequirement>
{
    protected override Task HandleRequirementAsync(AuthorizationHandlerContext context, PermissionRequirement requirement)
    {
        var granted = context.User.FindAll(CourseBridgeClaims.Permission)
            .Any(c => string.Equals(c.Value, requirement.Permission.ToString(), StringComparison.Ordinal));

        if (granted) context.Succeed(requirement);
        return Task.CompletedTask;
    }
}

/// <summary>
/// Builds an authorization policy on demand for any Permission value, so controllers can
/// write [RequiresPermission(Permission.HostLiveClass)] without registering policies by hand.
/// </summary>
public class PermissionPolicyProvider(Microsoft.Extensions.Options.IOptions<AuthorizationOptions> options)
    : DefaultAuthorizationPolicyProvider(options)
{
    public const string Prefix = "perm:";

    public override async Task<AuthorizationPolicy?> GetPolicyAsync(string policyName)
    {
        if (policyName.StartsWith(Prefix, StringComparison.Ordinal)
            && Enum.TryParse<Permission>(policyName[Prefix.Length..], out var permission))
        {
            return new AuthorizationPolicyBuilder()
                .RequireAuthenticatedUser()
                .AddRequirements(new PermissionRequirement(permission))
                .Build();
        }

        return await base.GetPolicyAsync(policyName);
    }
}

[AttributeUsage(AttributeTargets.Class | AttributeTargets.Method, AllowMultiple = true)]
public class RequiresPermissionAttribute(Permission permission)
    : AuthorizeAttribute(PermissionPolicyProvider.Prefix + permission)
{
}

public static class ClaimsPrincipalExtensions
{
    public static Guid UserId(this ClaimsPrincipal user) =>
        Guid.TryParse(user.FindFirstValue(ClaimTypes.NameIdentifier), out var id)
            ? id
            : throw new UnauthorizedAccessException("Token carries no subject.");

    public static UserRole Role(this ClaimsPrincipal user) =>
        Enum.TryParse<UserRole>(user.FindFirstValue(ClaimTypes.Role), out var r) ? r : UserRole.Student;

    public static SubscriptionTier Tier(this ClaimsPrincipal user) =>
        Enum.TryParse<SubscriptionTier>(user.FindFirstValue(CourseBridgeClaims.Tier), out var t) ? t : SubscriptionTier.Free;

    public static bool Has(this ClaimsPrincipal user, Permission permission) =>
        user.FindAll(CourseBridgeClaims.Permission).Any(c => c.Value == permission.ToString());
}
