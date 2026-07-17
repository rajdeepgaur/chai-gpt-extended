"use client";

import { isTextUIPart, type UIMessage } from "ai";
import type { ChatStatus } from "ai";

import {
  Conversation,
  ConversationContent,
  ConversationScrollButton,
} from "@/components/ai-elements/conversation";
import {
  Message,
  MessageContent,
  MessageResponse,
} from "@/components/ai-elements/message";
import { Loader } from "@/components/ai-elements/loader";


/* Detect if the web search tool is called by the assistant*/
type ChatPart = UIMessage["parts"][number];

function isWebSearchPart(part: ChatPart): part is ChatPart & { state?: string } {
  return part.type === "tool-web_search";
}

function isWebSearchRunning(part: ChatPart) {
  return (
    isWebSearchPart(part) &&
    "state" in part &&
    (part.state === "input-streaming" || part.state === "input-available")
  );
}


/** Extracts plain text from a `UIMessage` by joining all text parts. */
function getMessageText(message: UIMessage) {
  return message.parts
    .filter(isTextUIPart)
    .map((part) => part.text)
    .join("");
}

type ChatMessagesProps = {
  messages: UIMessage[];
  status: ChatStatus;
};

/**
 * Renders the conversation message list with markdown responses and a loading indicator.
 */
export function ChatMessages({ messages, status }: ChatMessagesProps) {
  const isWaiting =
    status === "submitted" && messages.at(-1)?.role === "user";

  const lastAssistantMessage = [...messages].reverse().find(
    (message) => message.role === "assistant"
  );

  const isSearchingWeb =
    lastAssistantMessage?.parts.some(isWebSearchRunning) ?? false;

  return (
    <Conversation>
      <ConversationContent className="py-8">
        {messages.map((message) => (
          <Message key={message.id} from={message.role}>
            <MessageContent>
              <MessageResponse>{getMessageText(message)}</MessageResponse>
            </MessageContent>
          </Message>
        ))}

        {isWaiting ? (
          <Message from="assistant">
            <MessageContent>
              <Loader />
            </MessageContent>
          </Message>
        ) : isSearchingWeb ? (
          <Message from="assistant">
            <MessageContent>
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <Loader size={14} />
                <span>Searching the web</span>
              </div>
            </MessageContent>
          </Message>
        ) : null}
      </ConversationContent>

    </Conversation>
  );
}