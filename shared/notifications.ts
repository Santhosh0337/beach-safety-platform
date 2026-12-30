export interface UpdateItem {
  id: string;
  beachId: string;
  exerciseId?: string;
  label: string;
  urgent: boolean;
  at: string;
  acknowledged: boolean;
  kind: 'exercise' | 'report' | 'notice';
}

export interface Updates {
  items: UpdateItem[];
  truncated: boolean;
  checked: string;
  publicKey: string | null;
  push: null | {
    state: 'waiting' | 'attempting' | 'accepted' | 'failed' | 'unknown' | 'expired';
    at: string;
  };
}
