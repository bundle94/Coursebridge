using CourseBridge.Api.Auth;
using CourseBridge.Api.Configuration;
using CourseBridge.Api.Contracts;
using CourseBridge.Api.Services;
using CourseBridge.Domain.Entities;
using CourseBridge.Domain.Enums;
using CourseBridge.Infrastructure.Persistence;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace CourseBridge.Api.Controllers;

/// <summary>
/// Everything an administrator can tune about how the platform behaves: which plan unlocks
/// which capability, the operational thresholds, and the course categories.
/// </summary>
[ApiController]
[Route("api/admin/config")]
public class PlatformConfigController(
    CourseBridgeDbContext db,
    PermissionMatrix matrix,
    PlatformSettings settings,
    ConfigAuditLog audit) : ControllerBase
{
    // ------------------------------------------------------------------
    // Permission matrix
    // ------------------------------------------------------------------

    /// <summary>Human grouping and wording for each permission, for the admin grid.</summary>
    private static readonly IReadOnlyDictionary<Permission, (string Group, string Label)> Describe =
        new Dictionary<Permission, (string, string)>
        {
            [Permission.ViewCourseCatalog] = ("Catalogue", "Browse the catalogue"),
            [Permission.EnrollInFreeCourse] = ("Catalogue", "Enrol in free courses"),
            [Permission.EnrollInPaidCourse] = ("Catalogue", "Enrol in paid courses"),
            [Permission.TrackOwnProgress] = ("Catalogue", "Track lesson progress"),
            [Permission.ReviewEnrolledCourse] = ("Catalogue", "Rate and review a course"),
            [Permission.ChatWithEnrolledCreator] = ("Messaging", "Chat with creators"),
            [Permission.ChatWithEnrolledStudents] = ("Messaging", "Chat with students"),
            [Permission.SendVoiceNote] = ("Messaging", "Send voice notes"),
            [Permission.VideoCallEnrolledCreator] = ("Messaging", "Video call a creator"),
            [Permission.VideoCallStudents] = ("Messaging", "Video call students"),
            [Permission.RespondToReviews] = ("Teaching", "Reply to reviews"),
            [Permission.CreateCourse] = ("Teaching", "Create courses"),
            [Permission.ManageOwnCourses] = ("Teaching", "Manage own courses"),
            [Permission.ViewOwnAnalytics] = ("Teaching", "View own analytics"),
            [Permission.JoinLiveClass] = ("Online classes", "Join online classes"),
            [Permission.HostLiveClass] = ("Online classes", "Host online classes"),
            [Permission.ManageUsers] = ("Administration", "Manage users"),
            [Permission.ManageAllCourses] = ("Administration", "Manage every course"),
            [Permission.ManageSubscriptions] = ("Administration", "Manage subscriptions"),
            [Permission.ViewPlatformAnalytics] = ("Administration", "View platform analytics"),
        };

    [HttpGet("permissions")]
    [RequiresPermission(Permission.ManageSubscriptions)]
    public async Task<ActionResult<IEnumerable<PermissionRowDto>>> Permissions(CancellationToken ct)
    {
        var rows = await matrix.RowsAsync(ct);

        return Ok(rows
            .Select(r =>
            {
                var described = Describe.GetValueOrDefault(r.Permission, ("Other", r.Permission.ToString()));
                return new PermissionRowDto(r.Role, r.Permission.ToString(), described.Item2, described.Item1, r.MinimumTier);
            })
            .OrderBy(r => r.Group).ThenBy(r => r.Label).ThenBy(r => r.Role)
            .ToArray());
    }

    /// <summary>Every permission that exists, so the grid can offer ones not yet granted.</summary>
    [HttpGet("permissions/catalogue")]
    [RequiresPermission(Permission.ManageSubscriptions)]
    public ActionResult<IEnumerable<object>> PermissionCatalogue() =>
        Ok(Enum.GetValues<Permission>()
            .Select(p =>
            {
                var described = Describe.GetValueOrDefault(p, ("Other", p.ToString()));
                return new { Permission = p.ToString(), Group = described.Item1, Label = described.Item2 };
            })
            .OrderBy(p => p.Group).ThenBy(p => p.Label)
            .ToArray());

    /// <summary>
    /// Sets the lowest tier that grants a permission to a role, or revokes it when
    /// MinimumTier is null.
    ///
    /// Permissions are stamped into the access token, so a change reaches a signed-in user
    /// when their token next refreshes - within the access token's lifetime, not instantly.
    /// </summary>
    [HttpPut("permissions")]
    [RequiresPermission(Permission.ManageSubscriptions)]
    public async Task<IActionResult> SetPermission(SetPermissionRequest request, CancellationToken ct)
    {
        if (!Enum.TryParse<Permission>(request.Permission, out var permission))
            return BadRequest(new ApiError("unknown_permission", "No such permission."));

        // Without this an admin can revoke their own access to this very screen.
        if (request.Role == UserRole.Admin
            && permission is Permission.ManageSubscriptions or Permission.ManageUsers
            && request.MinimumTier is null)
        {
            return BadRequest(new ApiError("locked_permission",
                "Administrators cannot have their own management permissions revoked here."));
        }

        var described = Describe.GetValueOrDefault(permission, ("Other", permission.ToString()));

        var previous = request.MinimumTier is null
            ? await matrix.RevokeAsync(request.Role, permission, ct)
            : await matrix.SetAsync(request.Role, permission, request.MinimumTier.Value, ct);

        await audit.RecordAsync(User, ConfigArea.Permission,
            $"{request.Role}:{permission}",
            $"{described.Item2} — {request.Role}",
            previous?.ToString() ?? "Not granted",
            request.MinimumTier?.ToString() ?? "Not granted", ct);

        return NoContent();
    }

    // ------------------------------------------------------------------
    // Operational settings
    // ------------------------------------------------------------------

    [HttpGet("settings")]
    [RequiresPermission(Permission.ManageSubscriptions)]
    public async Task<ActionResult<IEnumerable<SettingDto>>> Settings(CancellationToken ct)
    {
        var values = await settings.AllAsync(ct);
        var audit = await db.PlatformSettings
            .Select(s => new { s.Key, s.UpdatedAt, Who = s.UpdatedBy!.FirstName + " " + s.UpdatedBy.LastName })
            .ToListAsync(ct);

        return Ok(SettingCatalogue.All.Select(d =>
        {
            var row = audit.FirstOrDefault(a => a.Key == d.Key);
            return new SettingDto(
                d.Key, d.Group, d.Label, d.Description, d.Kind.ToString(),
                values.GetValueOrDefault(d.Key, d.Default), d.Default, d.Min, d.Max, d.Unit,
                row?.UpdatedAt, row?.Who?.Trim(), d.DependsOn);
        }).ToArray());
    }

    [HttpPut("settings")]
    [RequiresPermission(Permission.ManageSubscriptions)]
    public async Task<IActionResult> UpdateSetting(UpdateSettingRequest request, CancellationToken ct)
    {
        var definition = SettingCatalogue.Find(request.Key);
        if (definition is null) return NotFound(new ApiError("unknown_setting", "No such setting."));

        if (request.Value < definition.Min || request.Value > definition.Max)
            return BadRequest(new ApiError("out_of_range",
                $"{definition.Label} must be between {definition.Min} and {definition.Max}."));

        var previous = await settings.GetAsync(request.Key, ct);
        var stored = await settings.SetAsync(request.Key, request.Value, User.UserId(), ct);

        await audit.RecordAsync(User, ConfigArea.Setting, request.Key, definition.Label,
            Format(previous, definition.Unit), Format(stored ?? request.Value, definition.Unit), ct);

        return Ok(new { key = request.Key, value = stored });
    }

    // ------------------------------------------------------------------
    // Course categories
    // ------------------------------------------------------------------

    [HttpGet("categories")]
    [RequiresPermission(Permission.ManageAllCourses)]
    public async Task<ActionResult<IEnumerable<CategoryDto>>> Categories(CancellationToken ct)
    {
        var categories = await db.CourseCategories.OrderBy(c => c.Position).ThenBy(c => c.Name).ToListAsync(ct);
        var counts = await db.Courses.GroupBy(c => c.Category)
            .Select(g => new { Category = g.Key, Count = g.Count() }).ToListAsync(ct);

        return Ok(categories.Select(c => new CategoryDto(
            c.Id, c.Name, c.Slug, c.Position, c.IsActive,
            counts.FirstOrDefault(x => x.Category == c.Name)?.Count ?? 0)).ToArray());
    }

    [HttpPost("categories")]
    [RequiresPermission(Permission.ManageAllCourses)]
    public async Task<ActionResult<CategoryDto>> CreateCategory(UpsertCategoryRequest request, CancellationToken ct)
    {
        var name = request.Name.Trim();
        var slug = Mapping.Slugify(name);

        if (await db.CourseCategories.AnyAsync(c => c.Slug == slug, ct))
            return Conflict(new ApiError("category_exists", "A category with that name already exists."));

        var category = new CourseCategory
        {
            Name = name,
            Slug = slug,
            Position = request.Position > 0
                ? request.Position
                : await db.CourseCategories.CountAsync(ct) + 1,
            IsActive = request.IsActive
        };

        db.CourseCategories.Add(category);
        await db.SaveChangesAsync(ct);

        await audit.RecordAsync(User, ConfigArea.Category, category.Slug, $"Category “{category.Name}”",
            null, "Created", ct);

        return Ok(new CategoryDto(category.Id, category.Name, category.Slug, category.Position, category.IsActive, 0));
    }

    [HttpPut("categories/{id:int}")]
    [RequiresPermission(Permission.ManageAllCourses)]
    public async Task<IActionResult> UpdateCategory(int id, UpsertCategoryRequest request, CancellationToken ct)
    {
        var category = await db.CourseCategories.FirstOrDefaultAsync(c => c.Id == id, ct);
        if (category is null) return NotFound(new ApiError("category_not_found", "No such category."));

        var newName = request.Name.Trim();
        var before = $"{category.Name}{(category.IsActive ? "" : " (hidden)")}";

        // Courses store the category by name, so a rename has to carry them along.
        if (!string.Equals(newName, category.Name, StringComparison.Ordinal))
        {
            await db.Courses.Where(c => c.Category == category.Name)
                .ExecuteUpdateAsync(s => s.SetProperty(c => c.Category, newName), ct);
        }

        category.Name = newName;
        category.Slug = Mapping.Slugify(newName);
        category.Position = request.Position;
        category.IsActive = request.IsActive;

        await db.SaveChangesAsync(ct);

        await audit.RecordAsync(User, ConfigArea.Category, category.Slug, $"Category “{newName}”",
            before, $"{newName}{(category.IsActive ? "" : " (hidden)")}", ct);

        return NoContent();
    }

    [HttpDelete("categories/{id:int}")]
    [RequiresPermission(Permission.ManageAllCourses)]
    public async Task<IActionResult> DeleteCategory(int id, CancellationToken ct)
    {
        var category = await db.CourseCategories.FirstOrDefaultAsync(c => c.Id == id, ct);
        if (category is null) return NoContent();

        var inUse = await db.Courses.CountAsync(c => c.Category == category.Name, ct);
        if (inUse > 0)
            return BadRequest(new ApiError("category_in_use",
                $"{inUse} {(inUse == 1 ? "course uses" : "courses use")} this category. "
                + "Move them first, or hide the category instead of deleting it."));

        db.CourseCategories.Remove(category);
        await db.SaveChangesAsync(ct);

        await audit.RecordAsync(User, ConfigArea.Category, category.Slug, $"Category “{category.Name}”",
            category.Name, "Deleted", ct);

        return NoContent();
    }

    private static string Format(decimal value, string? unit) =>
        unit is null
            ? value.ToString("0.##", System.Globalization.CultureInfo.InvariantCulture)
            : $"{value.ToString("0.##", System.Globalization.CultureInfo.InvariantCulture)} {unit}";

    // ------------------------------------------------------------------
    // The log itself
    // ------------------------------------------------------------------

    /// <summary>Configuration changes, newest first. Append-only; nothing here can be edited.</summary>
    [HttpGet("changes")]
    [RequiresPermission(Permission.ViewPlatformAnalytics)]
    public async Task<ActionResult<PagedResult<ConfigChangeDto>>> Changes(
        [FromQuery] ConfigArea? area, [FromQuery] int page = 1, [FromQuery] int pageSize = 25,
        CancellationToken ct = default)
    {
        pageSize = Math.Clamp(pageSize, 1, 100);
        page = Math.Max(page, 1);

        var query = db.ConfigurationChanges.AsNoTracking();
        if (area is not null) query = query.Where(c => c.Area == area);

        var total = await query.CountAsync(ct);
        var rows = await query
            .OrderByDescending(c => c.ChangedAt)
            .Skip((page - 1) * pageSize).Take(pageSize)
            .Select(c => new ConfigChangeDto(
                c.Id, c.Area, c.Key, c.Label, c.OldValue, c.NewValue, c.ChangedByName, c.ChangedAt))
            .ToListAsync(ct);

        return Ok(new PagedResult<ConfigChangeDto>(rows, total, page, pageSize));
    }
}
