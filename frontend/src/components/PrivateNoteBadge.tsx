import { AlertTriangle, CircleMinus, Flag, MessageSquare, ThumbsUp } from 'lucide-react';
import './PrivateNotes.css';

export const privateNoteCategories = {
  complaint: { label: 'Complaint', icon: Flag },
  positive: { label: 'Good note', icon: ThumbsUp },
  concern: { label: 'Concern', icon: CircleMinus },
  warning: { label: 'Warning', icon: AlertTriangle },
  normal: { label: 'Normal', icon: MessageSquare },
};
export type PrivateNoteCategory = keyof typeof privateNoteCategories;
export type PrivateNote = {
  id: number;
  student_id: number;
  student_name: string;
  author_name: string;
  body: string;
  category: PrivateNoteCategory;
  resolved_at: string;
  created_at: string;
};

export default function PrivateNoteBadge({ category, resolved }: { category: PrivateNoteCategory; resolved?: boolean }) {
  const { label, icon: Icon } = privateNoteCategories[category] ?? privateNoteCategories.normal;
  return <span className="private-note-badge" data-category={category} data-resolved={category === "complaint" && resolved}>
    <Icon size={14} aria-hidden="true"/>
    {label}{category === 'complaint' && resolved !== undefined && (resolved ? ' · Resolved' : ' · Open')}
  </span>;
}
