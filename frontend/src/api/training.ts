import apiClient from '../lib/apiClient';
import {
  TrainingSession,
  TrainingSessionUpsertPayload,
} from '../types/training';

export interface TrainingSessionQueryParams {
  sessionDate?: string;
  startDate?: string;
  endDate?: string;
  limit?: number;
}

export async function fetchTrainingSessions(
  params: TrainingSessionQueryParams = {}
): Promise<TrainingSession[]> {
  const response = await apiClient.get('/training/sessions', {
    params: {
      session_date: params.sessionDate,
      start_date: params.startDate,
      end_date: params.endDate,
      limit: params.limit,
    },
  });
  return response.data as TrainingSession[];
}

export async function fetchTrainingSessionByDate(
  sessionDate: string
): Promise<TrainingSession | null> {
  const sessions = await fetchTrainingSessions({ sessionDate });
  return sessions.length > 0 ? sessions[0] : null;
}

export async function upsertTrainingSession(
  payload: TrainingSessionUpsertPayload
): Promise<TrainingSession> {
  const response = await apiClient.post('/training/sessions', payload);
  return response.data as TrainingSession;
}

export async function deleteTrainingSession(sessionId: string): Promise<void> {
  await apiClient.delete(`/training/sessions/${sessionId}`);
}
