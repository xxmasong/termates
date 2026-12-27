export interface MaintenanceStatus {
  active: boolean;
  until: number | null;
}

export interface MaintenanceStatusState extends MaintenanceStatus {
  now: number;
}
