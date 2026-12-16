// Client-safe: shared by the alert settings form and the server.

export type AlertSettingsField = "emailEnabled" | "webhookUrl";

export type AlertSettingsValues = {
  emailEnabled: boolean;
  webhookUrl: string;
};

export type AlertSettingsState = {
  errors?: Partial<Record<AlertSettingsField, string[]>>;
  message?: string;
  saved?: boolean;
  values?: AlertSettingsValues;
};

export type TestAlertState = { message?: string; ok?: boolean };
