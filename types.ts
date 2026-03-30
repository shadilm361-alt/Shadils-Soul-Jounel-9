export interface JournalEntry {
  id: string;
  content: string;
  createdAt: number;
  backgroundColor: string;
}

export interface UserProfile {
  username: string;
  avatar: string;
  uniqueCode: string;
}
