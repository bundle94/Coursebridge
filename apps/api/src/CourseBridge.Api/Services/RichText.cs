using Ganss.Xss;

namespace CourseBridge.Api.Services;

/// <summary>
/// Cleans the HTML a creator's editor produces before it is stored.
///
/// Sanitising on the way in rather than on the way out: the database then holds nothing
/// dangerous, every reader of the column is safe without having to remember, and a
/// request that bypasses the editor and posts raw markup gets the same treatment as one
/// that does not.
///
/// The allow-list is the editor's own schema and nothing more. Anything outside it -
/// script, iframe, style, event handlers, javascript: URLs - is dropped rather than
/// escaped, so a description cannot carry a payload waiting for a careless renderer.
/// </summary>
public static class RichText
{
    private static readonly HtmlSanitizer Sanitizer = Build();

    private static HtmlSanitizer Build()
    {
        var sanitizer = new HtmlSanitizer();

        sanitizer.AllowedTags.Clear();
        foreach (var tag in new[]
        {
            "p", "br", "strong", "b", "em", "i", "u", "s", "a",
            "h1", "h2", "h3", "ul", "ol", "li", "blockquote", "pre", "code", "span",
        })
        {
            sanitizer.AllowedTags.Add(tag);
        }

        sanitizer.AllowedAttributes.Clear();
        sanitizer.AllowedAttributes.Add("href");
        sanitizer.AllowedAttributes.Add("title");
        // TextAlign writes inline text-align; Color writes inline color.
        sanitizer.AllowedAttributes.Add("style");

        sanitizer.AllowedCssProperties.Clear();
        sanitizer.AllowedCssProperties.Add("text-align");
        sanitizer.AllowedCssProperties.Add("color");

        sanitizer.AllowedSchemes.Clear();
        sanitizer.AllowedSchemes.Add("http");
        sanitizer.AllowedSchemes.Add("https");
        sanitizer.AllowedSchemes.Add("mailto");

        // Links out of the product open in a new tab and must not hand the opener over.
        sanitizer.PostProcessNode += (_, e) =>
        {
            if (e.Node is AngleSharp.Html.Dom.IHtmlAnchorElement anchor)
            {
                anchor.SetAttribute("target", "_blank");
                anchor.SetAttribute("rel", "noopener noreferrer nofollow");
            }
        };

        return sanitizer;
    }

    public static string Clean(string? html) =>
        string.IsNullOrWhiteSpace(html) ? string.Empty : Sanitizer.Sanitize(html);

    /// <summary>
    /// The same content as plain text, for the places that cannot show markup - search,
    /// card summaries, notification emails. Written here beside the sanitiser so the two
    /// can never disagree about what the markup meant.
    /// </summary>
    public static string ToPlainText(string? html)
    {
        if (string.IsNullOrWhiteSpace(html)) return string.Empty;

        var text = System.Text.RegularExpressions.Regex.Replace(html, "<(br|/p|/h[1-6]|/li)[^>]*>", "\n");
        text = System.Text.RegularExpressions.Regex.Replace(text, "<[^>]+>", string.Empty);
        return System.Net.WebUtility.HtmlDecode(text).Trim();
    }
}
