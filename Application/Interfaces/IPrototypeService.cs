using Application.DTOs;
using System;
using System.Collections.Generic;
using System.Threading.Tasks;

namespace Application.Interfaces
{
    public interface IPrototypeService
    {
        Task<IEnumerable<GeneratedPrototypeDto>> GetByPlanIdAsync(Guid planId);
        Task<GeneratedPrototypeDto> GenerateAsync(GeneratePrototypeRequestDto dto);
        Task DeleteAsync(Guid id);
    }
}
