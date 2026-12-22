
import type { KnownBlock, Block } from '@slack/types';

/**
 * Renders a simple text message as a Slack Block Kit message.
 * This is a placeholder and will be expanded as needed.
 */
export function renderText(text: string): (KnownBlock | Block)[] {
  return [
    {
      type: 'section',
      text: {
        type: 'mrkdwn',
        text: text,
      },
    },
  ];
}

// TODO: Add more rendering functions for other component types (buttons, selects, etc.)
