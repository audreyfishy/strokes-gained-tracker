export interface TrainingExercise {
  id: string;
  exercise_name: string;
  exercise_reading?: string;
  reps: string;
  weight?: string;
  notes?: string;
  recorded_at: string;
}

export interface TrainingSession {
  id: string;
  session_date: string;
  exercises: TrainingExercise[];
  created_at?: string;
  updated_at?: string;
}

export interface TrainingSessionUpsertPayload {
  id?: string;
  session_date: string;
  exercises: TrainingExercise[];
}
