import { defineWidget, isObj, str } from '../kit';

export type ChalkboardBody = { conversation: string };

export default defineWidget<ChalkboardBody>({
  type: 'chalkboard',
  mount: 'wall',
  label: 'Chalkboard',
  verb: 'Read',
  top: 0.6,
  about: "A slate on the wall that shows one conversation's last 30 messages, live.",
  fields: { conversation: "The conversation's id." },
  example: { type: 'chalkboard', label: 'The long novel', conversation: 'conv-reading-1' },
  read(o, refuse) {
    const conversation = str(o.conversation);
    if (conversation) return { conversation };
    // The first format could point it at a room's chat, which meant asking Cabane for the room. A level now names the conversation.
    if (o.chat !== undefined || isObj(o.chat)) return refuse('A chalkboard no longer finds a room’s chat by itself: give it the chat’s `conversation` id instead of `chat`.');
    return null;
  },
});
