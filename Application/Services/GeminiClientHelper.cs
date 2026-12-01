using System;
using System.Collections.Generic;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Text;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;

namespace Application.Services
{
    public static class GeminiClientHelper
    {
        private static readonly HttpClient _httpClient = new HttpClient
        {
            Timeout = TimeSpan.FromMinutes(3)
        };

        // Modelos deprecados para nuevos usuarios que deben evitarse si aparecen en .env
        private static readonly HashSet<string> DeprecatedModels = new(StringComparer.OrdinalIgnoreCase)
        {
            "gemini-2.5-flash",
            "gemini-2.0-flash",
            "gemini-1.5-flash",
            "gemini-1.5-pro"
        };

        // Cadena ordenada por estabilidad y velocidad verificada
        private static readonly string[] DefaultModelChain =
        {
            "gemini-3.5-flash",
            "gemini-3-flash-preview",
            "gemini-3.1-flash-lite",
            "gemini-3.8-flash",
            "gemini-flash-latest"
        };

        public static string? GetApiKey(string? overrideKey = null)
        {
            var key = string.IsNullOrWhiteSpace(overrideKey)
                ? Environment.GetEnvironmentVariable("GEMINI_API_KEY")
                : overrideKey;

            key = key?.Trim().Trim('"').Trim('\'');
            if (string.IsNullOrWhiteSpace(key) || key.Contains("TU_API_KEY") || key.Contains("AQUI"))
                return null;

            return key;
        }

        public static List<string> GetCandidateModels()
        {
            var models = new List<string>();
            var configured = Environment.GetEnvironmentVariable("GEMINI_MODEL")?.Trim().Trim('"').Trim('\'');

            if (!string.IsNullOrWhiteSpace(configured) && !DeprecatedModels.Contains(configured))
            {
                models.Add(configured);
            }

            foreach (var fallback in DefaultModelChain)
            {
                if (!models.Contains(fallback, StringComparer.OrdinalIgnoreCase))
                    models.Add(fallback);
            }

            return models;
        }

        public static async Task<(string Text, string ModelUsed)> GenerateContentAsync(
            object requestBody,
            string apiKey,
            int perModelTimeoutSeconds = 45)
        {
            var jsonPayload = JsonSerializer.Serialize(requestBody);
            var candidates = GetCandidateModels();
            var errors = new List<string>();

            foreach (var model in candidates)
            {
                try
                {
                    using var cts = new CancellationTokenSource(TimeSpan.FromSeconds(perModelTimeoutSeconds));
                    var url = $"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key={apiKey}";
                    using var content = new StringContent(jsonPayload, Encoding.UTF8, "application/json");

                    using var response = await _httpClient.PostAsync(url, content, cts.Token);
                    var responseBody = await response.Content.ReadAsStringAsync(cts.Token);

                    if (!response.IsSuccessStatusCode)
                    {
                        errors.Add($"{model}: {(int)response.StatusCode} {response.StatusCode}");
                        Console.WriteLine($"[GeminiClientHelper] {model} falló con {(int)response.StatusCode}: {Truncate(responseBody, 250)}");

                        // Si es 401/403 (API key inválida), no tiene sentido probar otros modelos
                        if (response.StatusCode == HttpStatusCode.Unauthorized || response.StatusCode == HttpStatusCode.Forbidden)
                        {
                            throw new HttpRequestException($"Error de autenticación con Gemini ({(int)response.StatusCode}): {responseBody}");
                        }

                        // En 404, 429, 500, 503 probamos el siguiente modelo disponible
                        continue;
                    }

                    using var doc = JsonDocument.Parse(responseBody);
                    if (!doc.RootElement.TryGetProperty("candidates", out var candidatesProp) ||
                        candidatesProp.GetArrayLength() == 0)
                    {
                        errors.Add($"{model}: respuesta sin candidates");
                        continue;
                    }

                    var text = candidatesProp[0]
                        .GetProperty("content")
                        .GetProperty("parts")[0]
                        .GetProperty("text")
                        .GetString();

                    if (string.IsNullOrWhiteSpace(text))
                    {
                        errors.Add($"{model}: texto vacío");
                        continue;
                    }

                    return (text, model);
                }
                catch (TaskCanceledException)
                {
                    errors.Add($"{model}: timeout ({perModelTimeoutSeconds}s)");
                    Console.WriteLine($"[GeminiClientHelper] {model} excedió el timeout de {perModelTimeoutSeconds}s, probando siguiente modelo...");
                }
                catch (HttpRequestException)
                {
                    throw;
                }
                catch (Exception ex)
                {
                    errors.Add($"{model}: {ex.Message}");
                    Console.WriteLine($"[GeminiClientHelper] Error en {model}: {ex.Message}");
                }
            }

            throw new Exception($"Ningún modelo de Gemini respondió correctamente. Intentos: {string.Join(" | ", errors)}");
        }

        public static string CleanJsonString(string raw)
        {
            raw = raw.Trim();
            if (raw.StartsWith("```"))
            {
                int index = raw.IndexOf('\n');
                raw = index != -1 ? raw.Substring(index + 1) : raw.Substring(3);
                if (raw.EndsWith("```"))
                    raw = raw.Substring(0, raw.Length - 3);
            }
            return raw.Trim();
        }

        private static string Truncate(string s, int max) =>
            string.IsNullOrEmpty(s) ? "" : (s.Length <= max ? s : s.Substring(0, max) + "...");
    }
}
