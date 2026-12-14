"use client";

import { MessageSquare, Plus, Trash2 } from "lucide-react";
import type { ApiTutorConversation } from "@/types/api";
import { Button } from "@/components/ui/button";

interface ConversationListProps {
  conversations: ApiTutorConversation[];
  activeConversationId: string | null;
  onSelect: (conversationId: string) => void;
  onNewChat: () => void;
  onDelete: (conversationId: string) => void;
  isBusy: boolean;
}

export function ConversationList({
  conversations,
  activeConversationId,
  onSelect,
  onNewChat,
  onDelete,
  isBusy,
}: ConversationListProps) {
  return (
    <div className="flex flex-col rounded-xl border border-slate-200/90 bg-white p-3.5 shadow-xs space-y-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
          <MessageSquare className="h-3.5 w-3.5 text-indigo-600" />
          Conversations
        </span>
        <Button
          variant="outline"
          size="sm"
          onClick={onNewChat}
          disabled={isBusy}
          icon={<Plus className="h-3.5 w-3.5" />}
        >
          New Chat
        </Button>
      </div>

      {conversations.length === 0 ? (
        <p className="text-[11px] text-slate-400 py-1">
          No saved chats for this course yet.
        </p>
      ) : (
        <div className="space-y-1 max-h-44 overflow-y-auto pr-0.5">
          {conversations.map((conv) => {
            const isActive = conv.id === activeConversationId;
            return (
              <div
                key={conv.id}
                className={`group flex items-center justify-between gap-1.5 rounded-lg px-2.5 py-1.5 text-xs transition-colors ${
                  isActive
                    ? "bg-indigo-50 text-indigo-900 font-semibold border border-indigo-200/80"
                    : "text-slate-700 hover:bg-slate-50 border border-transparent"
                }`}
              >
                <button
                  type="button"
                  onClick={() => onSelect(conv.id)}
                  disabled={isBusy}
                  className="flex-1 text-left truncate cursor-pointer"
                >
                  {conv.title}
                </button>
                <button
                  type="button"
                  onClick={() => onDelete(conv.id)}
                  disabled={isBusy}
                  aria-label={`Delete conversation ${conv.title}`}
                  title="Delete conversation"
                  className="opacity-70 hover:opacity-100 text-slate-400 hover:text-rose-600 p-0.5 cursor-pointer"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
