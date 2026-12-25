import { API_URL } from '../../services/apiClient';

export const fetchCollegeAdminApi = async (path, method = 'GET', body = null) => {
  const token = localStorage.getItem('interviewiq_token');
  const headers = { 'Authorization': `Bearer ${token}` };
  if (body) headers['Content-Type'] = 'application/json';
  
  const res = await fetch(`${API_URL}/campus/admin${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined
  });
  
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    if (res.status === 401) throw new Error('Your session has expired. Please log in again.');
    if (res.status === 403) throw new Error(data?.error || 'You do not have permission for this action.');
    if (res.status === 404) throw new Error(data?.error || 'Resource not found.');
    if (res.status === 409) throw new Error(data?.error || 'This record already exists or conflicts with existing data.');
    if (res.status === 400) throw new Error(data?.error || 'Please check the entered information.');
    throw new Error(data?.error || 'Server error. Please try again.');
  }
  return data;
};
