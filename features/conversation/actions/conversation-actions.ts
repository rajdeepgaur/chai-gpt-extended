"use server";

import { createIdGenerator, type UIMessage } from "ai";
import type { Prisma } from "@/lib/generated/prisma/client";
import { loadChatMessages } from "@/features/ai/actions/chat-store";
import { requireUser } from "@/features/auth/action/require-user";
import { prisma } from "@/lib/db";
import { revalidatePath } from "next/cache";

/** Shape of a conversation row returned in the sidebar list. */
export type ConversationListItem = {
    id: string;
    title: string;
    isPinned: boolean;
    isArchived: boolean;
    lastMessageAt: Date;
    createdAt: Date;
    updatedAt: Date;
};

/** Shape of a conversation row returned in the branch picker. */
export type ConversationBranchItem = {
    id: string;
    title: string;
    isPinned: boolean;
    isArchived: boolean;
    lastMessageAt: Date;
    createdAt: Date;
    updatedAt: Date;
    parentConversationId: string | null;
    rootConversationId: string | null;
    forkMessageId: string | null;
};


/**
 * Verifies that a conversation exists and belongs to the given user.
 *
 * @throws {Error} When the conversation is not found or not owned by the user.
 */
async function assertOwnsConversation(conversationId: string, userId: string) {
    const conversation = await prisma.conversation.findFirst({
        where: {
            id: conversationId,
            userId
        }
    });

    if (!conversation) {
        throw new Error("Conversation not found")
    }

    return conversation
}

/** Returns the root conversation id for a thread, falling back to the row id. */
function getThreadRootId(conversation: {
    id: string;
    rootConversationId: string | null;
}) {
    return conversation.rootConversationId ?? conversation.id;
}

/** Extracts plain text from a stored `UIMessage`. */
function getMessageText(message: UIMessage) {
    return message.parts
        .filter((part) => part.type === "text")
        .map((part) => part.text)
        .join("");
}

/**
 * Fetches a single conversation owned by the current user.
 *
 * @param conversationId - The conversation to load.
 * @throws {Error} When the conversation is not found.
 */
export async function getConversation(conversationId: string) {
    const user = await requireUser();
    return assertOwnsConversation(conversationId, user.id)
}


/**
 * Lists non-archived conversations for the current user.
 * Conversations are ordered by creation time, newest first, so the oldest item sits at the bottom.
 */
export async function listConversations(): Promise<ConversationListItem[]> {
    const user = await requireUser();

    return prisma.conversation.findMany({
        where: { userId: user.id, isArchived: false },
        orderBy: [{ createdAt: "desc" }],
        select: {
            id: true,
            title: true,
            isPinned: true,
            isArchived: true,
            lastMessageAt: true,
            createdAt: true,
            updatedAt: true,
        },
    })
}

/**
 * Creates a new conversation for the current user.
 *
 * @param title - Optional title; defaults to "New Chat".
 */
export async function createConversation(title = "New Chat") {
    const user = await requireUser();

    return prisma.conversation.create({
        data: {
            userId: user.id,
            title: title.trim() || "New Chat",
        },
    });
}

/** Lists all conversations in the same thread as the given conversation. */
export async function listConversationBranches(
    conversationId: string
): Promise<ConversationBranchItem[]> {
    const user = await requireUser();
    const conversation = await assertOwnsConversation(conversationId, user.id);
    const rootConversationId = getThreadRootId(conversation);

    return prisma.conversation.findMany({
        where: {
            userId: user.id,
            OR: [{ id: rootConversationId }, { rootConversationId }],
        },
        orderBy: [{ createdAt: "asc" }],
        select: {
            id: true,
            title: true,
            isPinned: true,
            isArchived: true,
            lastMessageAt: true,
            createdAt: true,
            updatedAt: true,
            parentConversationId: true,
            rootConversationId: true,
            forkMessageId: true,
        },
    });
}

/** Creates a new branch by copying the current history up to a chosen message. */
export async function createConversationBranch(
    conversationId: string,
    forkMessageId: string
) {
    const user = await requireUser();
    const sourceConversation = await assertOwnsConversation(conversationId, user.id);
    const rootConversation = await prisma.conversation.findFirstOrThrow({
        where: {
            id: getThreadRootId(sourceConversation),
            userId: user.id,
        },
        select: {
            title: true,
        },
    });
    const sourceMessages = await loadChatMessages(conversationId);
    const forkIndex = sourceMessages.findIndex((message) => message.id === forkMessageId);

    if (forkIndex === -1) {
        throw new Error("Message not found");
    }

    const createBranchMessageId = createIdGenerator({ prefix: "msg", size: 16 });
    let clonedForkMessageId = "";
    const branchMessages = sourceMessages.slice(0, forkIndex + 1).map((message, index) => {
        const nextMessageId = createBranchMessageId();

        if (index === forkIndex) {
            clonedForkMessageId = nextMessageId;
        }

        return {
            ...message,
            id: nextMessageId,
        };
    });

    const branch = await prisma.$transaction(async (tx) => {
        const createdConversation = await tx.conversation.create({
            data: {
                userId: user.id,
                title: `Branch - ${rootConversation.title.trim() || "New Chat"}`,
                model: sourceConversation.model,
                systemPrompt: sourceConversation.systemPrompt,
                parentConversationId: sourceConversation.id,
                rootConversationId: getThreadRootId(sourceConversation),
                forkMessageId: clonedForkMessageId,
            },
        });

        await tx.message.createMany({
            data: branchMessages.map((message) => ({
                id: message.id,
                conversationId: createdConversation.id,
                role: message.role === "assistant" ? "ASSISTANT" : "USER",
                status: "COMPLETE",
                content: getMessageText(message),
                parts: message.parts as Prisma.InputJsonValue,
            })),
        });

        return createdConversation;
    });

    revalidatePath("/");
    revalidatePath(`/c/${sourceConversation.id}`);
    revalidatePath(`/c/${branch.id}`);

    return branch;
}

/**
 * Updates conversation metadata (title, pin, or archive status).
 *
 * @param conversationId - The conversation to update.
 * @param data - Fields to change; omitted fields are left unchanged.
 */
export async function updateConversation(
    conversationId: string,
    data: { title?: string; isPinned?: boolean; isArchived?: boolean }
) {
    const user = await requireUser();
    await assertOwnsConversation(conversationId, user.id);

    const conversation = await prisma.conversation.update({
        where: { id: conversationId },
        data: {
            ...(data.title !== undefined ? { title: data.title.trim() || "New Chat" } : {}),
            ...(data.isPinned !== undefined ? { isPinned: data.isPinned } : {}),
            ...(data.isArchived !== undefined ? { isArchived: data.isArchived } : {}),
        },
    });

    revalidatePath("/");
    revalidatePath(`/c/${conversationId}`);
    return conversation;
}

async function collectDescendantConversationIds(
    conversationId: string,
    userId: string
) {
    const conversationIds = new Set<string>([conversationId]);
    const queue = [conversationId];

    while (queue.length > 0) {
        const nextConversationId = queue.shift();
        if (!nextConversationId) continue;

        const children = await prisma.conversation.findMany({
            where: {
                userId,
                parentConversationId: nextConversationId,
            },
            select: { id: true },
        });

        for (const child of children) {
            if (!conversationIds.has(child.id)) {
                conversationIds.add(child.id);
                queue.push(child.id);
            }
        }
    }

    return Array.from(conversationIds);
}



/**
 * Permanently deletes a conversation owned by the current user.
 *
 * @param conversationId - The conversation to delete.
 * @returns The deleted conversation ID.
 */
export async function deleteConversation(conversationId: string) {
    const user = await requireUser();
    const conversation = await assertOwnsConversation(conversationId, user.id);
    const rootConversationId = getThreadRootId(conversation);
    const isRootConversation = conversation.id === rootConversationId;

    if (isRootConversation) {
        await prisma.conversation.deleteMany({
            where: {
                userId: user.id,
                OR: [{ id: rootConversationId }, { rootConversationId }],
            },
        });
    } else {
        const descendantConversationIds = await collectDescendantConversationIds(
            conversation.id,
            user.id
        );

        await prisma.conversation.deleteMany({
            where: {
                userId: user.id,
                id: { in: descendantConversationIds },
            },
        });
    }

    revalidatePath("/");
    revalidatePath(`/c/${conversationId}`);

    return {
        id: conversationId,
        redirectTo: isRootConversation ? null : conversation.parentConversationId ?? rootConversationId,
    };
}