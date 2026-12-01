export interface Project {
  id: string;
  name: string;
  createdAt: Date;
}

export interface Conversation {
  id: string;
  title: string | null;
  projectId: string | null;
  createdAt: Date;
}

export const projects = new Map<string, Project>();
export const conversations = new Map<string, Conversation>();
