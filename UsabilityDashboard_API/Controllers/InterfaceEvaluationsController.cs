using Application.DTOs;
using Application.Interfaces;
using Microsoft.AspNetCore.Mvc;
using System;
using System.Threading.Tasks;

namespace UsabilityDashboard_API.Controllers
{
    [ApiController]
    [Route("api/[controller]")]
    public class InterfaceEvaluationsController : ControllerBase
    {
        private readonly IInterfaceEvaluationService _service;

        public InterfaceEvaluationsController(IInterfaceEvaluationService service)
        {
            _service = service;
        }

        [HttpGet("by-plan/{planId}")]
        public async Task<IActionResult> GetByPlan(Guid planId)
        {
            var result = await _service.GetByPlanIdAsync(planId);
            if (result == null) return NotFound();
            return Ok(result);
        }

        [HttpPost("save/{planId}")]
        public async Task<IActionResult> Save(Guid planId, [FromBody] SaveInterfaceEvaluationDto dto)
        {
            var saved = await _service.SaveAsync(planId, dto);
            return Ok(saved);
        }

        [HttpPost("analyze/{planId}")]
        public async Task<IActionResult> AnalyzeWithAi(Guid planId, [FromBody] AnalyzeInterfaceRequestDto dto)
        {
            var analysis = await _service.AnalyzeWithAiAsync(planId, dto);
            return Ok(analysis);
        }
    }
}
