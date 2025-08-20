import { apiFetch } from '../../../utils/api';

export async function askAi(question) {
  // keep the API details here so UI stays dumb
  return apiFetch('chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: { question },
  });
}
