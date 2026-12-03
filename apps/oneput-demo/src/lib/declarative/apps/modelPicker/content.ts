import { infoRow } from '@oneput/oneput/shared/declarative/infoRow.js';
import { standardRow } from '@oneput/oneput/shared/declarative/standardRow.js';
import type { ModelInfo } from '../../../service/ModelService.js';

export type ModelsContext = {
  provider: string;
  models: readonly ModelInfo[];
  /** The message of the last failure. Empty after a success. */
  message: string;
};

type ModelsSnapshot = { context: ModelsContext };

/** The view sources of the Model picker demo. All of them read the snapshot. */
export const content = {
  slot: {
    title: ({ context }: ModelsSnapshot) => `Models: ${context.provider}`,
    errorMessage: ({ context }: ModelsSnapshot) => context.message
  },
  menu: {
    // Each row sends its model, which becomes the output of the machine.
    models: ({ context }: ModelsSnapshot) =>
      context.models.map((model) => ({
        id: model.id,
        params: { text: model.name, detail: model.id },
        send: { type: 'PICK_MODEL' as const, model }
      }))
  },
  menuItem: { default: standardRow, info: infoRow }
};

export type ModelsContent = typeof content;
