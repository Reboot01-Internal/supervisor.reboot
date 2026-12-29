import WorkspacePageHeading, { WorkspaceCounts } from "../components/WorkspacePageHeading";
import { ArrowLeft, ArrowRight, Check, Search, Layers, Layers2, Phone, ShieldCheck, GraduationCap, UsersRound, UserRoundPlus, UserRoundMinus, ListChecks } from "lucide-react";
import "./AdminAssignPage.css";
import { useEffect, useMemo, useState } from "react";
import AdminLayout from "../components/AdminLayout";
import UserAvatar from "../components/UserAvatar";
import { apiFetch } from "../lib/api";
import { fetchRebootAvatars } from "../lib/rebootAvatars";
import { fetchRebootPhones } from "../lib/rebootPhones";
import { useLocation, useNavigate } from "react-router-dom";
// import "../admin.css";

type User = {
  id: number;
  full_name: string;
  nickname: string;
  email: string;
  cohort: string;
  role: string;
};

function initialsOf(name: string) {
  const n = (name || "").trim();
  if (!n) return "?";
  const parts = n.split(/\s+/).slice(0, 2);
  return parts.map((p) => (p[0] || "").toUpperCase()).join("") || "?";
}

function safeLower(v: unknown) {
  return String(v ?? "").toLowerCase();
}

function displayNickname(nickname: string) {
  const n = (nickname || "").trim();
  if (!n) return "";
  return n.startsWith("@") ? n : `@${n}`;
}

function normalizeCohort(value: string) {
  const cohort = String(value || "").trim();
  if (!cohort) return "";
  if (cohort.toLowerCase() === "unknown cohort") return "";
  return cohort;
}

function adminContact(phoneByLogin: Record<string, string>, user: User) {
  const login = String(user.nickname || user.email.split("@")[0] || "").trim().toLowerCase();
  return phoneByLogin[login] || "-";
}

export default function AssignPage() {
  const nav = useNavigate();
  const [supervisors, setSupervisors] = useState<User[]>([]);
  const [students, setStudents] = useState<User[]>([]);
  const [assigned, setAssigned] = useState<User[]>([]);
  const [avatarByLogin, setAvatarByLogin] = useState<Record<string, string>>({});
  const [phoneByLogin, setPhoneByLogin] = useState<Record<string, string>>({});

  const [selectedSup, setSelectedSup] = useState<User | null>(null);

  const [supQ, setSupQ] = useState("");
  const [stuQ, setStuQ] = useState("");
  const [assignedQ, setAssignedQ] = useState("");
  const [stuCohort, setStuCohort] = useState("all");
  const [assignedCohort, setAssignedCohort] = useState("all");

  const [selectedStuIds, setSelectedStuIds] = useState<Set<number>>(new Set());
  const [selectedAssignedIds, setSelectedAssignedIds] = useState<Set<number>>(new Set());

  const [loadingAssigned, setLoadingAssigned] = useState(false);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState("");
  const [ok, setOk] = useState("");
  const [loading, setLoading] = useState(true);
const location = useLocation();

const from = location.state?.from === "users" ? "users" : "supervisors";
const backTo = location.state?.backTo || "/admin/supervisors";

  async function loadBase() {
    setErr("");
    try {
      const [sups, studs] = await Promise.all([
        apiFetch("/admin/assign/supervisors"),
        apiFetch("/admin/assign/students"),
      ]);
      setSupervisors(sups || []);
      setStudents(studs || []);
      setSelectedSup(null);
      setAssigned([]);
      setSelectedStuIds(new Set());
      setSelectedAssignedIds(new Set());
      setStuCohort("all");
      setAssignedCohort("all");
    } catch (e: any) {
      setErr(e.message || "Failed to load");
    } finally {
      setLoading(false);
    }
  }

  async function loadAssigned(supervisorId: number) {
    setErr("");
    setOk("");
    setLoadingAssigned(true);
    try {
      const res = await apiFetch(`/admin/assign/list?supervisor_id=${supervisorId}`);
      setAssigned(res || []);
      setSelectedAssignedIds(new Set());
    } catch (e: any) {
      setErr(e.message || "Failed to load assigned talents");
      setAssigned([]);
      setSelectedAssignedIds(new Set());
    } finally {
      setLoadingAssigned(false);
    }
  }

  useEffect(() => {
    loadBase();
  }, []);

  useEffect(() => {
    let alive = true;

    async function loadAvatars() {
      const logins = [...supervisors, ...students, ...assigned]
        .map((user) => user.nickname || user.email.split("@")[0])
        .filter(Boolean);
      if (logins.length === 0) {
        setAvatarByLogin({});
        return;
      }
      try {
        const next = await fetchRebootAvatars(logins);
        if (!alive) return;
        setAvatarByLogin(next);
      } catch {
        if (!alive) return;
        setAvatarByLogin({});
      }
    }

    void loadAvatars();
    return () => {
      alive = false;
    };
  }, [supervisors, students, assigned]);

  useEffect(() => {
    let alive = true;

    async function loadPhones() {
      const logins = [...supervisors, ...students, ...assigned]
        .map((user) => user.nickname || user.email.split("@")[0])
        .filter(Boolean);
      if (logins.length === 0) {
        setPhoneByLogin({});
        return;
      }
      try {
        const next = await fetchRebootPhones(logins);
        if (!alive) return;
        setPhoneByLogin(next);
      } catch {
        if (!alive) return;
        setPhoneByLogin({});
      }
    }

    void loadPhones();
    return () => {
      alive = false;
    };
  }, [supervisors, students, assigned]);

  useEffect(() => {
    if (selectedSup) {
      loadAssigned(selectedSup.id);
      setSelectedStuIds(new Set());
      setSelectedAssignedIds(new Set());
      setAssignedQ("");
      setAssignedCohort("all");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedSup?.id]);

  const assignedIds = useMemo(() => new Set(assigned.map((a) => a.id)), [assigned]);

  const availableCohortOptions = useMemo(() => {
    return [...new Set(
      students
        .filter((s) => !assignedIds.has(s.id))
        .map((s) => normalizeCohort(s.cohort))
        .filter(Boolean)
    )].sort((a, b) => a.localeCompare(b));
  }, [students, assignedIds]);

  const assignedCohortOptions = useMemo(() => {
    return [...new Set(
      assigned
        .map((s) => normalizeCohort(s.cohort))
        .filter(Boolean)
    )].sort((a, b) => a.localeCompare(b));
  }, [assigned]);

  //   Search includes nickname
  const visibleSupervisors = useMemo(() => {
    const q = supQ.trim().toLowerCase();
    return supervisors.filter((s) => {
      if (!q) return true;
      return (
        safeLower(s.full_name).includes(q) ||
        safeLower(s.email).includes(q) ||
        safeLower(s.nickname).includes(q)
      );
    });
  }, [supervisors, supQ]);

  //   Search includes nickname
  const visibleStudents = useMemo(() => {
    const q = stuQ.trim().toLowerCase();
    return students
      .filter((s) => !assignedIds.has(s.id))
      .filter((s) => stuCohort === "all" || normalizeCohort(s.cohort) === stuCohort)
      .filter((s) => {
        if (!q) return true;
        return (
          safeLower(s.full_name).includes(q) ||
          safeLower(s.email).includes(q) ||
          safeLower(s.nickname).includes(q)
        );
      });
  }, [students, assignedIds, stuQ, stuCohort]);

  const visibleAssigned = useMemo(() => {
    const q = assignedQ.trim().toLowerCase();
    return assigned
      .filter((s) => assignedCohort === "all" || normalizeCohort(s.cohort) === assignedCohort)
      .filter((s) => {
        if (!q) return true;
        return (
          safeLower(s.full_name).includes(q) ||
          safeLower(s.email).includes(q) ||
          safeLower(s.nickname).includes(q)
        );
      });
  }, [assigned, assignedQ, assignedCohort]);

  function toggleStudent(id: number) {
    setSelectedStuIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function selectAllVisible() {
    setSelectedStuIds((prev) => {
      const next = new Set(prev);
      visibleStudents.forEach((s) => next.add(s.id));
      return next;
    });
  }

  function clearSelected() {
    setSelectedStuIds(new Set());
  }

  function toggleAssigned(id: number) {
    setSelectedAssignedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function selectAllAssignedVisible() {
    setSelectedAssignedIds((prev) => {
      const next = new Set(prev);
      visibleAssigned.forEach((s) => next.add(s.id));
      return next;
    });
  }

  function clearAssignedSelection() {
    setSelectedAssignedIds(new Set());
  }

  async function addSelected() {
    if (!selectedSup) {
      setErr("Select a supervisor first.");
      return;
    }
    if (selectedStuIds.size === 0) return;

    setSaving(true);
    setErr("");
    setOk("");

    const supId = selectedSup.id;
    const ids = Array.from(selectedStuIds);

    try {
      await Promise.all(
        ids.map((studentId) =>
          apiFetch("/admin/assign", {
            method: "POST",
            body: JSON.stringify({ supervisor_id: supId, student_id: studentId }),
          })
        )
      );

      await loadAssigned(supId);
      const refreshed = await apiFetch("/admin/assign/students");
      setStudents(refreshed || []);
      setSelectedStuIds(new Set());
      setOk(`Assigned ${ids.length} talent${ids.length === 1 ? "" : "s"}.`);
    } catch (e: any) {
      setErr(e.message || "Failed to assign selected talents");
    } finally {
      setSaving(false);
    }
  }

  async function removeSelectedAssigned() {
    if (!selectedSup || saving || selectedAssignedIds.size === 0) return;

    const ids = Array.from(selectedAssignedIds);
    setErr("");
    setOk("");
    setSaving(true);
    try {
      await Promise.all(
        ids.map((studentId) =>
          apiFetch("/admin/assign/remove", {
            method: "POST",
            body: JSON.stringify({ supervisor_id: selectedSup.id, student_id: studentId }),
          })
        )
      );
      await loadAssigned(selectedSup.id);
      const refreshed = await apiFetch("/admin/assign/students");
      setStudents(refreshed || []);
      setSelectedAssignedIds(new Set());
      setOk(`Removed ${ids.length} talent${ids.length === 1 ? "" : "s"}.`);
    } catch (e: any) {
      setErr(e.message || "Failed to unassign selected talents");
    } finally {
      setSaving(false);
    }
  }

  function identity(person: User, supervisor = false) {
    const login = (person.nickname || person.email.split("@")[0]).toLowerCase();
    const phone = adminContact(phoneByLogin, person);
    return <>
      <span className="as-avatar">
        <UserAvatar src={avatarByLogin[login]} alt={person.full_name} fallback={initialsOf(person.full_name)} sizeClass="w-12 h-12"/>
        {supervisor && <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 11l2-8m5 11 8-9m-4 15 7-2"/></svg>}
      </span>
      <span className="as-person">
        <strong>{person.full_name}</strong>
        <small>{displayNickname(person.nickname)}</small>
        {phone !== "-" && <span><Phone size={12}/>{phone}</span>}
      </span>
    </>;
  }

  function search(label: string, value: string, update: (q:string)=>void) {
    return <label className="as-field"><Search size={16}/>
      <input type="search" aria-label={label} placeholder={label === "Search supervisors" ? label : "Search talents"} value={value} onChange={e=>update(e.target.value)}/>
    </label>;
  }

  function talentPanel(current: boolean) {
    const rows = current ? visibleAssigned : visibleStudents;
    const selection = current ? selectedAssignedIds : selectedStuIds;
    const cohort = current ? assignedCohort : stuCohort;
    const cohorts = current ? assignedCohortOptions : availableCohortOptions;
    const query = current ? assignedQ : stuQ;
    const changeQuery = current ? setAssignedQ : setStuQ;
    const changeCohort = current ? setAssignedCohort : setStuCohort;
    const title = current ? "Assigned talents" : "Available talents";
    const Icon = current ? UsersRound : GraduationCap;
    const Action = current ? UserRoundMinus : UserRoundPlus;
    if (!selectedSup || loadingAssigned) return (
      <section className="as-panel" data-current={current}>
        <h2><Icon/>{title}</h2>
        <div className="as-empty">
          <Icon size={30}/>
          {loadingAssigned ? "Loading talents…" : current ? "Assigned talents will appear here." : "Choose a supervisor to start assigning talents."}
        </div>
      </section>
    );
    return <section className="as-panel" data-current={current}>
      <h2><Icon/>{title}<small>{rows.length}</small></h2>
      <p className="as-owner">{current ? "Assigned to" : "Assign to"} <strong>{selectedSup.full_name}</strong></p>
      <div className="as-filters">
        {search("Search "+title.toLowerCase(), query, changeQuery)}
        <label className="as-field">{cohort === "all" ? <Layers size={16}/> : <Layers2 size={16}/>}
          <select aria-label={title+" cohort"} value={cohort} onChange={e=>changeCohort(e.target.value)}>
            <option value="all">All cohorts</option>
            {cohorts.map(c=><option key={c}>{c}</option>)}
          </select>
        </label>
      </div>
      <div className="as-actions">
        <button disabled={saving || !rows.length} onClick={current ? selectAllAssignedVisible : selectAllVisible}><ListChecks size={16}/>Select shown</button>
        <button disabled={saving || !selection.size} onClick={current ? clearAssignedSelection : clearSelected}>Clear</button>
        <button disabled={saving || !selection.size} onClick={current ? removeSelectedAssigned : addSelected}>
          <Action size={16}/>{current ? "Unassign" : "Assign"} ({selection.size})
        </button>
      </div>
      <div className="as-list">
        {rows.map(person=><label className="as-row" key={person.id}>
          <input type="checkbox" disabled={saving} checked={selection.has(person.id)}
            onChange={()=>current ? toggleAssigned(person.id) : toggleStudent(person.id)}/>
          {identity(person)}
          {normalizeCohort(person.cohort) && <small>{normalizeCohort(person.cohort)}</small>}
        </label>)}
        {!rows.length && <div className="as-empty"><Icon/>
          {query || cohort !== "all" ? <>No matching talents
            <button onClick={()=>{changeQuery("");changeCohort("all")}}>Reset filters</button></> :
            current ? "No talents assigned yet." : "No available talents."}
        </div>}
      </div>
    </section>;
  }

  return <AdminLayout active={from === "users" ? "users" : "supervisors"} title="Assign talents" hideHeader>
    <WorkspacePageHeading label="Admin space" title="Assign " accent="talents"
      summary={loading ? "Loading…" : <WorkspaceCounts items={[
        [supervisors.length, "supervisor"], [students.length, "available talent"],
        ...(selectedSup && !loadingAssigned ? [[assigned.length, "assigned talent"] as const] : [])
      ]}/>}>
      <button className="as-back" onClick={()=>nav(backTo)}><ArrowLeft size={16}/>Back</button>
    </WorkspacePageHeading>
    <div className="assignment-workspace">
      {err && <p role="alert">{err}</p>}
      {ok && <p role="status">{ok}</p>}
      <div className="as-columns">
        <section className="as-panel">
          <h2><ShieldCheck/>Supervisors<small>{visibleSupervisors.length}</small></h2>
          {search("Search supervisors",supQ,setSupQ)}
          <div className="as-cards">
            {visibleSupervisors.map(s=>{
              const active = selectedSup?.id === s.id;
              return <button key={s.id} aria-pressed={active} disabled={saving || loadingAssigned}
                onClick={()=>{
                  if (active) return;
                  setStuQ(""); setStuCohort("all"); setLoadingAssigned(true); setSelectedSup(s);
                }}>
                {identity(s,true)}{active ? <Check size={18}/> : <ArrowRight size={18}/>}
              </button>;
            })}
            {!loading && !visibleSupervisors.length && !err && <div className="as-empty">No supervisors found.</div>}
          </div>
        </section>
        {talentPanel(false)}
        {talentPanel(true)}
      </div>
    </div>
  </AdminLayout>;
}
