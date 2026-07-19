-- AlterTable
ALTER TABLE "Conversation" ADD COLUMN     "forkMessageId" TEXT,
ADD COLUMN     "parentConversationId" TEXT,
ADD COLUMN     "rootConversationId" TEXT;

-- CreateIndex
CREATE INDEX "Conversation_rootConversationId_idx" ON "Conversation"("rootConversationId");

-- CreateIndex
CREATE INDEX "Conversation_parentConversationId_idx" ON "Conversation"("parentConversationId");

-- CreateIndex
CREATE INDEX "Conversation_forkMessageId_idx" ON "Conversation"("forkMessageId");
