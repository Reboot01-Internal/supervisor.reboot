import { ArrowDown, ChevronsUp, Equal, Flame, CircleCheck, CircleDashed, Clock3, Ban } from "lucide-react";

export function PriorityIcon({priority}: {priority: string}) {
  const Icon = priority === "urgent" ? Flame : priority === "high" ? ChevronsUp : priority === "low" ? ArrowDown : Equal;
  return <Icon aria-hidden="true" size={15} data-priority={priority}/>;
}

export function CardState({status}: {status: string}) {
  const [Icon, text] = status === "done" ? [CircleCheck, "Completed"] as const
    : status === "blocked" ? [Ban, "Blocked"] as const
    : status === "doing" ? [Clock3, "In progress"] as const
    : [CircleDashed, "To do"] as const;
  return <span className="task-state" data-status={status}><Icon size={14} aria-hidden="true"/>{text}</span>;
}
