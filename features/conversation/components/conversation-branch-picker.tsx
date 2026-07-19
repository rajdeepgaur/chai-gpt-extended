"use client";

import { useRouter } from "next/navigation";
import { ChevronDownIcon, GitBranchIcon } from "lucide-react";

import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuRadioGroup,
    DropdownMenuRadioItem,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

import { useConversationBranches } from "@/features/conversation/hooks/use-conversation";
import type { ConversationBranchItem } from "@/features/conversation/actions/conversation-actions";

type ConversationBranchPickerProps = {
    conversationId: string;
    className?: string;
    initialBranches: ConversationBranchItem[];
};

/** Header branch picker that switches between conversations in the same thread. */
export function ConversationBranchPicker({
    conversationId,
    className,
    initialBranches,
}: ConversationBranchPickerProps) {
    const router = useRouter();
    const { data: branches } = useConversationBranches(
        conversationId,
        initialBranches
    );

    const currentBranch = branches?.find((branch) => branch.id === conversationId);
    const isBranchConversation = Boolean(currentBranch?.parentConversationId);
    const hasChildBranches = Boolean(
        branches?.some((branch) => branch.parentConversationId === conversationId)
    );
    const showBranchDropdown = isBranchConversation || hasChildBranches;
    const branchLabel = currentBranch?.title ?? "Chat";

    if (!showBranchDropdown) {
        return (
            <div className={cn("min-w-0 text-sm font-medium", className)}>
                <span className="truncate">{branchLabel}</span>
            </div>
        );
    }

    return (
        <DropdownMenu>
            <DropdownMenuTrigger
                className={cn(
                    "inline-flex h-9 max-w-full items-center justify-start gap-2 rounded-md border border-input bg-background px-3 text-sm shadow-sm outline-none transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50",
                    className
                )}
            >
                <GitBranchIcon className="size-4" />
                <span className="truncate">{branchLabel}</span>
                <ChevronDownIcon className="ml-1 size-4 opacity-60" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-80">
                <div className="px-2 py-1 text-xs text-muted-foreground">
                    Branches
                </div>
                <DropdownMenuRadioGroup
                    onValueChange={(nextConversationId) => {
                        if (nextConversationId !== conversationId) {
                            router.push(`/c/${nextConversationId}`);
                        }
                    }}
                    value={conversationId}
                >
                    {branches?.map((branch) => (
                        <DropdownMenuRadioItem key={branch.id} value={branch.id}>
                            <span className="truncate">{branch.title}</span>
                        </DropdownMenuRadioItem>
                    ))}
                </DropdownMenuRadioGroup>
            </DropdownMenuContent>
        </DropdownMenu>
    );
}