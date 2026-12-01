using Application.DTOs;
using System;
using System.Threading.Tasks;

namespace Application.Interfaces
{
    public interface IInterfaceEvaluationService
    {
        Task<InterfaceEvaluationDto?> GetByPlanIdAsync(Guid planId);
        Task<InterfaceEvaluationDto> SaveAsync(Guid planId, SaveInterfaceEvaluationDto dto);
        Task<AiInterfaceAnalysisResponseDto> AnalyzeWithAiAsync(Guid planId, AnalyzeInterfaceRequestDto dto);
    }
}
