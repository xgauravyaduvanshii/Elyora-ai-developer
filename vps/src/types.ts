export type AgentCapabilities = {
  allowCommandExecution: boolean;
  allowFileDelete: boolean;
  allowFileWrite: boolean;
  allowPortKill: boolean;
  sudo: boolean;
};

export type AgentConfig = {
  apiKeyPreview?: string;
  capabilities: AgentCapabilities;
  machineId?: string;
  machineName?: string;
  publicKey?: string;
  relayUrl?: string;
  serverUrl?: string;
  sessionToken?: string;
  signingKey?: string;
  version: 1;
};

export type AgentMetadata = {
  arch: string;
  cpuCount: number;
  currentUser: string;
  cpuUsagePercent?: number | null;
  diskBytes: number | null;
  diskFreeBytes?: number | null;
  diskUsedBytes?: number | null;
  diskUsedPercent?: number | null;
  gpu?: {
    count: number;
    devices: Array<{
      memoryTotalMiB?: number | null;
      memoryUsedMiB?: number | null;
      name: string;
      utilizationPercent?: number | null;
    }>;
    present: boolean;
  };
  hostname: string;
  loadAverage?: number[];
  memoryFreeBytes?: number;
  memoryUsedBytes?: number;
  memoryUsedPercent?: number;
  os: string;
  privateIp: string | null;
  publicIp: string | null;
  ramBytes: number;
  runningPorts: PortInfo[];
  sudoCapability: boolean;
  uptimeSeconds: number;
};

export type PortInfo = {
  command?: string;
  host?: string;
  pid?: number;
  port: number;
  protocol: string;
};

export type RelayEnvelope = {
  machineId: string;
  nonce: string;
  payload: unknown;
  signature: string;
  timestamp: number;
  type: string;
};
