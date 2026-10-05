import axios from 'axios';

const API_BASE_URL = import.meta.env.VITE_API_URL || '/api/v1';

export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  timeout: 10000,
  headers: {
    'Content-Type': 'application/json',
  },
  withCredentials: true,
});

// Response interceptor for consistent response data extraction
apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    // Standard error logging
    if (error.response?.data?.error) {
      console.warn('API Error Response:', error.response.data.error);
    }
    return Promise.reject(error);
  }
);
