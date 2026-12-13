export type ReminderModeActionState = {
  status: "idle" | "success" | "error";
  message: string;
};

export const INITIAL_REMINDER_MODE_STATE: ReminderModeActionState = {
  status: "idle",
  message: "",
};
