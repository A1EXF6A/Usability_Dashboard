using Application.DTOs;
using Application.Interfaces;
using Microsoft.AspNetCore.Mvc;
using System;
using System.Threading.Tasks;

namespace UsabilityDashboard_API.Controllers
{
    [ApiController]
    [Route("api/[controller]")]
    public class PrototypesController : ControllerBase
    {
        private readonly IPrototypeService _service;

        public PrototypesController(IPrototypeService service)
        {
            _service = service;
        }

        [HttpGet("by-plan/{planId}")]
        public async Task<IActionResult> GetByPlan(Guid planId)
        {
            var list = await _service.GetByPlanIdAsync(planId);
            return Ok(list);
        }

        [HttpPost("generate")]
        public async Task<IActionResult> Generate([FromBody] GeneratePrototypeRequestDto dto)
        {
            var generated = await _service.GenerateAsync(dto);
            return Ok(generated);
        }

        [HttpDelete("{id}")]
        public async Task<IActionResult> Delete(Guid id)
        {
            await _service.DeleteAsync(id);
            return NoContent();
        }
    }
}
