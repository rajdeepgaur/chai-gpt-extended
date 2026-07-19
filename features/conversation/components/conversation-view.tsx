"use client";
import { Separator } from '@/components/ui/separator';
import { SidebarTrigger } from '@/components/ui/sidebar';
import { useQueryClient } from '@tanstack/react-query';
import { DefaultChatTransport, type UIMessage } from 'ai';
import { useChat } from "@ai-sdk/react"
import React, { useMemo } from 'react'
import { useCreateConversationBranch } from '../hooks/use-conversation';
import { queryKeys } from '../utils/query-keys';
import { toast } from 'sonner';
import { ChatEmpty } from './chat-empty';
import { ChatMessages } from './chat-messages';
import { ChatComposer } from './chat-composer';
import { ConversationBranchPicker } from './conversation-branch-picker';
import type { ConversationBranchItem } from '../actions/conversation-actions';

type ConversationViewProps = {
    conversationId: string;
    initialMessages: UIMessage[];
    initialBranches: ConversationBranchItem[];
};

/**
 * Main chat view — header, message list (or empty state), and composer with streaming.
 */

export const ConversationView = ({ conversationId, initialMessages, initialBranches }: ConversationViewProps) => {

    const queryClient = useQueryClient();
    const createBranch = useCreateConversationBranch(conversationId);
    const currentBranch = initialBranches.find((branch) => branch.id === conversationId);
    const parentBranch = currentBranch?.parentConversationId
        ? initialBranches.find((branch) => branch.id === currentBranch.parentConversationId)
        : undefined;

    const transport = useMemo(() => new DefaultChatTransport({
        api: "/api/chat",
        prepareSendMessagesRequest: ({ id, messages }) => ({
            body: {
                id, message: messages.at(-1)
            }
        })
    }), []);

    const { messages, sendMessage, status } = useChat({
        id: conversationId,
        messages: initialMessages,
        transport,
        onFinish: () => {
            void queryClient.invalidateQueries({
                queryKey: queryKeys.conversations.all,
            });
        },
        onError: (error) => {
            toast.error(error.message);
        },
    })

    return (
        <div className="flex h-full min-h-0 flex-1 flex-col">
            <header className="flex h-14 shrink-0 items-center gap-2 border-b px-3">
                <SidebarTrigger />
                <Separator orientation="vertical" className="mx-1 h-4" />
                <ConversationBranchPicker
                    conversationId={conversationId}
                    className="min-w-0"
                    initialBranches={initialBranches}
                />
            </header>
            
            {messages.length === 0 ? (
                <ChatEmpty />
            ) : (
                <ChatMessages
                    messages={messages}
                    onForkMessage={(messageId) => {
                        createBranch.mutate(messageId);
                    }}
                    forkMessageId={currentBranch?.forkMessageId ?? undefined}
                    forkedFromConversationId={currentBranch?.parentConversationId ?? undefined}
                    forkedFromConversationTitle={parentBranch?.title}
                    status={status}
                />
            )}

            <ChatComposer
                onSend={(text) => {
                    void sendMessage({ text });
                }}
                isSending={status !== "ready"}
                autoFocus
            />
        </div>
    )
}
