import { apiClient } from './api';
import { ApiResponse, HealthStatusResponse } from '../types';

export const HealthService = {
  async getHealthStatus(): Promise<HealthStatusResponse> {
    const response = await apiClient.get<ApiResponse<HealthStatusResponse>>('/health');
    return response.data.data;
  },
};

