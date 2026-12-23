using CourseBridge.Api.Contracts;
using CourseBridge.Domain.Entities;

namespace CourseBridge.Api.Services;

/// <summary>
/// Picks a few courses worth suggesting to one person, from what they said about themselves
/// and what they have already enrolled in.
///
/// Scored rather than filtered, so a thin signal still produces something: a brand new
/// account with no stated interests and no enrolments falls through to what is simply
/// popular and well rated, instead of an empty panel.
/// </summary>
public static class Recommender
{
    private record Scored(Course Course, int Score, string Reason);

    /// <summary>
    /// Ranks candidates. Weights are deliberately small integers so the ordering stays
    /// explainable - every point comes from one named signal.
    /// </summary>
    public static IReadOnlyList<CourseRecommendationDto> Rank(
        IEnumerable<Course> candidates,
        IReadOnlyCollection<string> interestCategories,
        IReadOnlyCollection<string> enrolledCategories,
        Course? viewing,
        int take,
        bool newestFirst = false) =>
        RankCourses(candidates, interestCategories, enrolledCategories, viewing, take, newestFirst)
            .Select(x => new CourseRecommendationDto(x.Course.ToListItem(), x.Reason))
            .ToArray();

    /// <summary>
    /// The same ranking, stopping short of mapping, for callers that need to enrich the
    /// winners first - fetching enrolled avatars for every candidate just to throw most of
    /// them away is work nobody asked for.
    /// </summary>
    public static IReadOnlyList<(Course Course, string Reason)> RankCourses(
        IEnumerable<Course> candidates,
        IReadOnlyCollection<string> interestCategories,
        IReadOnlyCollection<string> enrolledCategories,
        Course? viewing,
        int take,
        bool newestFirst = false)
    {
        var scored = new List<Scored>();

        foreach (var course in candidates)
        {
            var score = 0;
            string? reason = null;

            // What they told us they want counts for most - they chose it deliberately.
            if (interestCategories.Contains(course.Category))
            {
                score += 3;
                reason = $"You said you are interested in {course.Category}";
            }

            // Then the course they are looking at right now.
            if (viewing is not null && course.CreatorId == viewing.CreatorId)
            {
                score += 2;
                reason ??= $"Also by {viewing.Creator?.FullName ?? "this creator"}";
            }

            if (viewing is not null && course.Category == viewing.Category)
            {
                score += 2;
                reason ??= $"More {course.Category}, like this one";
            }

            // Then what they have actually done, which is weaker than a stated interest
            // only because it may be a one-off.
            if (enrolledCategories.Contains(course.Category))
            {
                score += 1;
                reason ??= $"You have taken {course.Category} before";
            }

            // A well-rated course is a safer suggestion than an unrated one.
            if (course.Reviews.Count >= 2 && course.Reviews.Average(r => r.Rating) >= 4)
            {
                score += 1;
                reason ??= "Highly rated by other learners";
            }

            scored.Add(new Scored(course, score, reason ?? "Popular on CourseBridge"));
        }

        // The tie-break is what makes "new in the catalogue" different from "recommended":
        // the same signals rank the courses, then recency rather than popularity settles
        // the draws. Without it a brand new course could never outrank an established one,
        // which is the opposite of what a "new courses" panel is for.
        var ordered = newestFirst
            ? scored
                .OrderByDescending(x => x.Score)
                .ThenByDescending(x => x.Course.CreatedAt)
            : scored
                .OrderByDescending(x => x.Score)
                .ThenByDescending(x => x.Course.Reviews.Count == 0 ? 0 : x.Course.Reviews.Average(r => r.Rating))
                .ThenByDescending(x => x.Course.Enrollments.Count);

        return ordered
            .Take(take)
            .Select(x => (x.Course, x.Reason))
            .ToArray();
    }
}
