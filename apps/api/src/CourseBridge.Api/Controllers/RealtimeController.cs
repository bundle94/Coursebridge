using CourseBridge.Api.Auth;
using CourseBridge.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace CourseBridge.Api.Controllers;

[ApiController]
[Route("api/realtime")]
[Authorize]
public class RealtimeController(IceServers ice) : ControllerBase
{
    /// <summary>
    /// The ICE servers for this caller, including a TURN credential when one is
    /// configured. Authenticated, and minted per user, so a relay cannot be handed
    /// around by anyone who happens to read the page source.
    /// </summary>
    [HttpGet("ice")]
    public ActionResult<IEnumerable<IceServerDto>> Ice() => Ok(ice.For(User.UserId()));
}
