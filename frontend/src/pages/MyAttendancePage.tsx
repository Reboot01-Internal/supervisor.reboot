import { ChevronLeft } from "lucide-react";
import { Link } from "react-router-dom";
import AdminLayout from "../components/AdminLayout";
import MyAttendance from "../components/MyAttendance";
import WorkspacePageHeading from "../components/WorkspacePageHeading";

export default function MyAttendancePage() {
  return <AdminLayout active="dashboard" title="My attendance" hideHeader>
    <div className="attendance-banner">
      <WorkspacePageHeading label="My space" title="My " accent="attendance"
        summary="Your required dates, recorded hours and attendance details.">
        <Link className="attendance-secondary" to="/dashboard"><ChevronLeft size={16}/>Back to dashboard</Link>
      </WorkspacePageHeading>
    </div>
    <MyAttendance full/>
  </AdminLayout>;
}
