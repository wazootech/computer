
import { SocketModeClient } from '@slack/socket-mode';
import { WebClient } from '@slack/web-api';

export interface SlackConnectionOptions {
  appToken: string;
  botToken: string;
}

export function createSlackConnection(options: SlackConnectionOptions) {
  const socketModeClient = new SocketModeClient({ appToken: options.appToken });
  const webClient = new WebClient(options.botToken);

  socketModeClient.on('connecting', () => {
    console.log('⚡️ Connecting to Slack Socket Mode...');
  });

  socketModeClient.on('connected', () => {
    console.log('✅ Connected to Slack Socket Mode');
  });

  socketModeClient.on('disconnected', () => {
    console.log('🛑 Disconnected from Slack Socket Mode');
  });

  socketModeClient.on('error', (error) => {
    console.error('️🚨 Slack Socket Mode Error:', error);
  });

  // Example: Attach a listener for incoming messages
  // socketModeClient.on('slack_event', async ({ ack, body }) => {
  //   await ack();
  //   if (body.event.type === 'message' && body.event.subtype === undefined) {
  //     // Handle the message
  //     console.log('Received a message:', body.event.text);
  //   }
  // });

  return {
    start: async () => {
      await socketModeClient.start();
      console.log('⚡️ Slack Socket Mode client started');
    },
    stop: async () => {
      await socketModeClient.disconnect();
      console.log('🛑 Slack Socket Mode client stopped');
    },
    webClient, // Expose webClient for API calls
  };
}
