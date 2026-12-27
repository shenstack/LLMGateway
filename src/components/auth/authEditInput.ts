import type { AuthAccount } from "../../types";

export type AuthEditInput = Pick<AuthAccount, "id" | "label" | "priority" | "weight" | "model_mapping"> & {
  model_mapping_disabled?: string[][];
};
