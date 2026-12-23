namespace CourseBridge.Api.Configuration;

/// <summary>
/// The country list offered in the profile form, as ISO 3166-1 alpha-2.
///
/// A fixed list rather than free text, because the whole point of collecting this is to
/// group by it: "UK", "U.K." and "United Kingdom" are three rows to a GROUP BY and no
/// amount of charting repairs that later. Validation happens server-side too, so a
/// hand-rolled request cannot put rubbish in the column.
/// </summary>
public static class Countries
{
    public record Country(string Code, string Name);

    public static readonly IReadOnlyList<Country> All =
    [
        new("AR", "Argentina"), new("AU", "Australia"), new("AT", "Austria"),
        new("BD", "Bangladesh"), new("BE", "Belgium"), new("BR", "Brazil"),
        new("BG", "Bulgaria"), new("CA", "Canada"), new("CL", "Chile"),
        new("CN", "China"), new("CO", "Colombia"), new("HR", "Croatia"),
        new("CZ", "Czechia"), new("DK", "Denmark"), new("EG", "Egypt"),
        new("EE", "Estonia"), new("FI", "Finland"), new("FR", "France"),
        new("DE", "Germany"), new("GH", "Ghana"), new("GR", "Greece"),
        new("HK", "Hong Kong"), new("HU", "Hungary"), new("IS", "Iceland"),
        new("IN", "India"), new("ID", "Indonesia"), new("IE", "Ireland"),
        new("IL", "Israel"), new("IT", "Italy"), new("JP", "Japan"),
        new("JO", "Jordan"), new("KE", "Kenya"), new("LV", "Latvia"),
        new("LT", "Lithuania"), new("LU", "Luxembourg"), new("MY", "Malaysia"),
        new("MT", "Malta"), new("MX", "Mexico"), new("MA", "Morocco"),
        new("NL", "Netherlands"), new("NZ", "New Zealand"), new("NG", "Nigeria"),
        new("NO", "Norway"), new("PK", "Pakistan"), new("PE", "Peru"),
        new("PH", "Philippines"), new("PL", "Poland"), new("PT", "Portugal"),
        new("RO", "Romania"), new("SA", "Saudi Arabia"), new("RS", "Serbia"),
        new("SG", "Singapore"), new("SK", "Slovakia"), new("SI", "Slovenia"),
        new("ZA", "South Africa"), new("KR", "South Korea"), new("ES", "Spain"),
        new("LK", "Sri Lanka"), new("SE", "Sweden"), new("CH", "Switzerland"),
        new("TW", "Taiwan"), new("TH", "Thailand"), new("TN", "Tunisia"),
        new("TR", "Türkiye"), new("UA", "Ukraine"), new("AE", "United Arab Emirates"),
        new("GB", "United Kingdom"), new("US", "United States"), new("UY", "Uruguay"),
        new("VN", "Vietnam"),
    ];

    private static readonly HashSet<string> Codes =
        All.Select(c => c.Code).ToHashSet(StringComparer.OrdinalIgnoreCase);

    public static bool IsKnown(string? code) => code is not null && Codes.Contains(code);
}
