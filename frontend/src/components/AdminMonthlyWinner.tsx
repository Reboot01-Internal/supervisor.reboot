import { useEffect, useState, type FormEvent } from "react";
import { ImagePlus, Trash2, Trophy, Undo2 } from "lucide-react";
import { apiFetch } from "../lib/api";
import { useAuth } from "../lib/auth";
import { firstWinnerMonth, loadMonthlyWinner, winnerPortraitUrl } from "../lib/monthlyWinner";
import { fetchRebootAvatar } from "../lib/rebootAvatars";
import { landingTeam } from "./LandingExperience";
import "./AdminMonthlyWinner.css";

export default function AdminMonthlyWinner() {
  const [month, setMonth] = useState(firstWinnerMonth);
  const [saving, setSaving] = useState(false);
  return <section className="desk-people admin-monthly-winner" aria-labelledby="admin-winner-title">
    <header>
      <h2 id="admin-winner-title"><span className="monthly-winner-admin-icon"><Trophy size={19} aria-hidden="true"/></span> Winner of the Month</h2>
      <label>Month <input type="month" min={firstWinnerMonth} value={month} disabled={saving} onChange={event => {
        const value = event.target.value;
        if (/^\d{4}-(0[1-9]|1[0-2])$/.test(value) && value >= firstWinnerMonth) setMonth(value);
      }}/></label>
    </header>
    <WinnerEditor key={month} month={month} saving={saving} setSaving={setSaving}/>
  </section>;
}

function WinnerEditor({ month, saving, setSaving }: { month: string; saving: boolean; setSaving: (saving: boolean) => void }) {
  const { jwt } = useAuth();
  const [name, setName] = useState("");
  const teamMember = landingTeam.find(person => person.name.toLowerCase() === name.trim().toLowerCase() || person.username === name.trim().toLowerCase());
  const [story, setStory] = useState("");
  const clearing = !name.trim() && !story.trim();
  const [published, setPublished] = useState(false);
  const [hasPortrait, setHasPortrait] = useState(false);
  const [removePortrait, setRemovePortrait] = useState(false);
  const [photo, setPhoto] = useState<File | null>(null);
  const [avatarLogin, setAvatarLogin] = useState("");
  const [avatarResult, setAvatarResult] = useState<{ login: string; file: File | null } | null>(null);
  const avatar = avatarLogin && avatarResult?.login === avatarLogin ? avatarResult : null;
  const avatarLoading = Boolean(avatarLogin && !avatar && !photo && !removePortrait);
  const selectedPhoto = removePortrait ? null : photo ?? avatar?.file ?? null;
  const [preview, setPreview] = useState("");
  const [loadStatus, setLoadStatus] = useState<"loading" | "ready" | "error">("loading");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [photoVersion, setPhotoVersion] = useState(0);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    loadMonthlyWinner(month, controller.signal).then(winner => {
      if (controller.signal.aborted) return;
      setName(winner?.name ?? "");
      setStory(winner?.story ?? "");
      setPublished(Boolean(winner));
      setHasPortrait(Boolean(winner?.has_portrait));
      setLoadStatus("ready");
    }).catch(() => { if (!controller.signal.aborted) setLoadStatus("error"); });
    return () => controller.abort();
  }, [month, retry]);

  useEffect(() => {
    if (!avatarLogin) return;
    const controller = new AbortController();
    const { signal } = controller;
    async function loadAvatar() {
      try {
        const url = await fetchRebootAvatar(avatarLogin);
        if (!url) throw new Error("Profile photo unavailable");
        const response = await fetch(url, { signal });
        if (!response.ok) throw new Error("Profile photo unavailable");
        const blob = await response.blob();
        if (blob.type !== "image/jpeg" && blob.type !== "image/png") throw new Error("Unsupported photo format");
        const file = new File([blob], `reboot-avatar.${blob.type === "image/png" ? "png" : "jpg"}`, { type: blob.type });
        if (!signal.aborted) setAvatarResult({ login: avatarLogin, file });
      } catch {
        if (!signal.aborted) setAvatarResult({ login: avatarLogin, file: null });
      }
    }
    void loadAvatar();
    return () => controller.abort();
  }, [avatarLogin]);

  useEffect(() => {
    if (!selectedPhoto) return;
    const url = URL.createObjectURL(selectedPhoto);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [selectedPhoto]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (avatarLoading) return;
    if (!clearing && (!name.trim() || !story.trim())) {
      setNotice("");
      setError("Enter both a winner name and a reason, or leave both empty to clear this month.");
      return;
    }
    const form = event.currentTarget;
    const body = new FormData(form);
    const hasUpload = Boolean(selectedPhoto?.size);
    if (selectedPhoto?.size) body.set("portrait", selectedPhoto);
    else body.delete("portrait");
    if (removePortrait) body.set("remove_portrait", "true");
    setSaving(true);
    setNotice("");
    setError("");
    try {
      await apiFetch(`/admin/monthly-winner?month=${month}`, {
        method: "POST",
        headers: { Authorization: `Bearer ${jwt}` },
        body,
      });
      setPublished(!clearing);
      setHasPortrait(!clearing && (hasUpload || (hasPortrait && !removePortrait)));
      setRemovePortrait(false);
      setPhoto(null);
      setAvatarLogin("");
      setAvatarResult(null);
      setPreview("");
      setPhotoVersion(version => version + 1);
      form.querySelector<HTMLInputElement>('input[type="file"]')!.value = "";
      setNotice(clearing ? "Winner cleared for this month." : "Winner published on the landing page.");
    } catch (error) {
      setError(error instanceof Error ? error.message : "Could not save the winner.");
    } finally {
      setSaving(false);
    }
  }

  if (loadStatus === "loading") return <p className="desk-roster" role="status">Loading winner…</p>;
  if (loadStatus === "error") return <p className="desk-roster" role="alert">Could not load the winner. <button type="button" onClick={() => {
    setLoadStatus("loading");
    setRetry(value => value + 1);
  }}>Retry</button></p>;

  return <form className="desk-roster monthly-winner-editor" onSubmit={save}>
    <div className="monthly-winner-editor-fields">
      <label>Winner name
        <input name="name" list="monthly-winner-team" maxLength={120} value={name} disabled={saving} onChange={event => {
          const value = event.target.value;
          const normalized = value.trim().toLowerCase();
          const member = landingTeam.find(person => person.name.toLowerCase() === normalized || person.username === normalized);
          setName(value);
          setAvatarLogin(member?.username ?? "");
          if (member) setRemovePortrait(false);
        }}/>
      </label>
      <datalist id="monthly-winner-team">
        {landingTeam.map(person => <option key={person.username} value={person.name}/>)}
      </datalist>
      <label>Why they won
        <textarea name="story" maxLength={2000} rows={4} value={story} disabled={saving} onChange={event => setStory(event.target.value)}/>
      </label>
    </div>
    <div className="monthly-winner-photo-panel">
      <img className="monthly-winner-editor-preview" src={selectedPhoto ? preview || undefined : hasPortrait && !removePortrait
        ? `${winnerPortraitUrl(month)}&v=${photoVersion}` : "/monthly-winner-trophy.webp"} alt="Winner spotlight preview"/>
      <div className="monthly-winner-photo-controls">
        <label className="monthly-winner-photo-upload">
          <ImagePlus size={16} aria-hidden="true"/>{(hasPortrait || selectedPhoto) && !removePortrait ? "Replace photo" : "Add photo"}
          <input aria-label="Winner photo" name="portrait" type="file" accept="image/jpeg,image/png" disabled={saving} onChange={event => {
            const file = event.currentTarget.files?.[0] ?? null;
            setPreview("");
            setPhoto(file);
            if (file) setRemovePortrait(false);
          }}/>
        </label>
        {teamMember && (!avatar || Boolean(photo) || removePortrait) && <button type="button" disabled={saving || avatarLoading} onClick={event => {
          const picker = event.currentTarget.form?.elements.namedItem("portrait") as HTMLInputElement | null;
          if (picker) picker.value = "";
          setPhoto(null);
          setRemovePortrait(false);
          setAvatarLogin(teamMember.username);
        }}>Use Reboot photo</button>}
        {(hasPortrait || selectedPhoto || removePortrait) && <button type="button" disabled={saving} onClick={event => {
          const picker = event.currentTarget.form?.elements.namedItem("portrait") as HTMLInputElement | null;
          if (picker) picker.value = "";
          setPhoto(null);
          setPreview("");
          setRemovePortrait(!removePortrait);
        }}>{removePortrait ? <Undo2 size={15} aria-hidden="true"/> : <Trash2 size={15} aria-hidden="true"/>}
          {removePortrait ? "Undo removal" : "Remove photo"}
        </button>}
      </div>
      {photo && <small>{photo.name}</small>}
      {avatarLoading && <small role="status">Loading Reboot photo…</small>}
      {!photo && !removePortrait && avatar?.file && <small>Reboot profile photo</small>}
      {!photo && !removePortrait && avatar && !avatar.file && <small>Reboot photo unavailable. You can add one.</small>}
      {removePortrait && <small>The trophy will replace the photo when you save.</small>}
    </div>
    <div className="monthly-winner-editor-actions">
      <button type="submit" disabled={saving || avatarLoading || (clearing && !published)}>{saving ? "Saving…" : clearing && published ? "Clear winner" : published ? "Save changes" : "Publish winner"}</button>
      {notice && <p role="status">{notice}</p>}
      {error && <p role="alert">{error}</p>}
    </div>
  </form>;
}
