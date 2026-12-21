import SupervisorMonthlyMatrix from './SupervisorMonthlyMatrix';

export default function MyMonthlyReport({ compact = false, revision = 0 }: { compact?: boolean; revision?: number }) {
 return <SupervisorMonthlyMatrix revision={revision} personal compact={compact}/>;
}
