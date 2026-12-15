const STORAGE_KEY = "ai_interviewer:last_job_setup";

export const loadJobSetup = () => {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { role: "", vacancy: "" };

    const parsed = JSON.parse(raw);
    return {
      role: typeof parsed?.role === "string" ? parsed.role : "",
      vacancy: typeof parsed?.vacancy === "string" ? parsed.vacancy : "",
    };
  } catch {
    return { role: "", vacancy: "" };
  }
};

export const saveJobSetup = ({ role, vacancy }) => {
  const trimmedRole = typeof role === "string" ? role.trim() : "";
  const trimmedVacancy = typeof vacancy === "string" ? vacancy.trim() : "";

  if (!trimmedRole || !trimmedVacancy) return;

  try {
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ role: trimmedRole, vacancy: trimmedVacancy }),
    );
  } catch {
    // Prefilling is only a convenience; ignore unavailable storage.
  }
};
