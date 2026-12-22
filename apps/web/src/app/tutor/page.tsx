"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  Sparkles,
  Send,
  ChevronDown,
  AlertCircle,
  Loader2,
  BookOpen,
  Square,
  AlertTriangle,
} from "lucide-react";
import {
  ApiClientError,
  coursesApi,
  documentsApi,
  tutorApi,
} from "@/lib/api-client";
import type {
  ApiCitationSource,
  ApiCourse,
  ApiCourseSourcesSummary,
  ApiTutorConversation,
  ApiTutorMessage,
  TutorMode,
} from "@/types/api";
import { CitationCards } from "@/components/tutor/citation-cards";
import { ConversationList } from "@/components/tutor/conversation-list";
import { SourcesPanel } from "@/components/tutor/sources-panel";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";

interface StreamingDraft {
  question: string;
  answer: string;
  citations: ApiCitationSource[];
  grounded: boolean;
}

const SUGGESTED_PROMPTS = [
  "Summarize the core concepts covered in the uploaded documents.",
  "What are the most important definitions or theorems to remember for exams?",
  "Walk me step-by-step through the key mechanism explained in my notes.",
  "Compare the main trade-offs or approaches discussed in these slides.",
];

export default function TutorPage() {
  const [courses, setCourses] = useState<ApiCourse[]>([]);
  const [selectedCourseId, setSelectedCourseId] = useState<string>("");
  const [isCoursesLoading, setIsCoursesLoading] = useState(true);

  const [tutorMode, setTutorMode] = useState<TutorMode>("detailed");
  const [sources, setSources] = useState<ApiCourseSourcesSummary | null>(null);
  const [selectedDocIds, setSelectedDocIds] = useState<string[]>([]);
  const [isEmbeddingCourse, setIsEmbeddingCourse] = useState(false);

  const [conversations, setConversations] = useState<ApiTutorConversation[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(
    null
  );
  const [messages, setMessages] = useState<ApiTutorMessage[]>([]);
  const [isConversationLoading, setIsConversationLoading] = useState(false);

  const [inputMessage, setInputMessage] = useState("");
  const [isStreaming, setIsStreaming] = useState(false);
  const [showMobileSidebar, setShowMobileSidebar] = useState(false);
  const [streamingDraft, setStreamingDraft] = useState<StreamingDraft | null>(
    null
  );
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const abortControllerRef = useRef<AbortController | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let active = true;
    coursesApi
      .list()
      .then((list) => {
        if (!active) {
          return;
        }
        setCourses(list);
        if (list.length > 0) {
          setSelectedCourseId(list[0].id);
        }
      })
      .catch((error: unknown) => {
        if (active) {
          setErrorMessage(
            error instanceof ApiClientError
              ? error.detail
              : "Unable to load your courses."
          );
        }
      })
      .finally(() => {
        if (active) {
          setIsCoursesLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!selectedCourseId) {
      return;
    }
    let active = true;

    Promise.all([
      tutorApi.getCourseSources(selectedCourseId),
      tutorApi.listConversations(selectedCourseId),
    ])
      .then(async ([sourcesRes, convList]) => {
        if (!active) {
          return;
        }
        setSources(sourcesRes);
        setConversations(convList);
        setSelectedDocIds([]);
        if (convList.length > 0) {
          const firstId = convList[0].id;
          setActiveConversationId(firstId);
          const detail = await tutorApi.getConversation(firstId);
          if (active) {
            setMessages(detail.messages);
          }
        } else {
          setActiveConversationId(null);
          setMessages([]);
        }
      })
      .catch((error: unknown) => {
        if (active) {
          setErrorMessage(
            error instanceof ApiClientError
              ? error.detail
              : "Failed to load AI Tutor workspace."
          );
        }
      });

    return () => {
      active = false;
    };
  }, [selectedCourseId]);

  useEffect(() => {
    if (typeof messagesEndRef.current?.scrollIntoView === "function") {
      messagesEndRef.current.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages, streamingDraft?.answer]);

  const handleSelectConversation = async (conversationId: string) => {
    setErrorMessage(null);
    setIsConversationLoading(true);
    try {
      const detail = await tutorApi.getConversation(conversationId);
      setActiveConversationId(detail.id);
      setMessages(detail.messages);
      if (
        detail.tutor_mode === "socratic" ||
        detail.tutor_mode === "detailed" ||
        detail.tutor_mode === "exam"
      ) {
        setTutorMode(detail.tutor_mode);
      }
    } catch (error) {
      setErrorMessage(
        error instanceof ApiClientError
          ? error.detail
          : "Unable to load conversation."
      );
    } finally {
      setIsConversationLoading(false);
    }
  };

  const handleNewChat = async () => {
    if (!selectedCourseId || isStreaming) {
      return;
    }
    setErrorMessage(null);
    try {
      const created = await tutorApi.createConversation({
        course_id: selectedCourseId,
        tutor_mode: tutorMode,
      });
      setConversations((prev) => [created, ...prev]);
      setActiveConversationId(created.id);
      setMessages([]);
    } catch (error) {
      setErrorMessage(
        error instanceof ApiClientError
          ? error.detail
          : "Unable to create a new conversation."
      );
    }
  };

  const handleDeleteConversation = async (conversationId: string) => {
    if (isStreaming) {
      return;
    }
    setErrorMessage(null);
    try {
      await tutorApi.deleteConversation(conversationId);
      setConversations((prev) => prev.filter((c) => c.id !== conversationId));
      if (activeConversationId === conversationId) {
        setActiveConversationId(null);
        setMessages([]);
      }
    } catch (error) {
      setErrorMessage(
        error instanceof ApiClientError
          ? error.detail
          : "Unable to delete conversation."
      );
    }
  };

  const handleGenerateEmbeddings = async () => {
    if (!selectedCourseId) {
      return;
    }
    setIsEmbeddingCourse(true);
    setErrorMessage(null);
    try {
      await documentsApi.embedCourse(selectedCourseId);
      const refreshed = await tutorApi.getCourseSources(selectedCourseId);
      setSources(refreshed);
    } catch (error) {
      setErrorMessage(
        error instanceof ApiClientError
          ? error.detail
          : "Couldn't prepare your course materials right now. Please try again."
      );
    } finally {
      setIsEmbeddingCourse(false);
    }
  };

  const handleToggleDocument = (docId: string) => {
    setSelectedDocIds((prev) =>
      prev.includes(docId)
        ? prev.filter((id) => id !== docId)
        : [...prev, docId]
    );
  };

  const handleStopStreaming = () => {
    abortControllerRef.current?.abort();
  };

  const handleSendMessage = async (e?: React.FormEvent) => {
    if (e) {
      e.preventDefault();
    }
    const question = inputMessage.trim();
    if (!question || !selectedCourseId || isStreaming) {
      return;
    }

    setErrorMessage(null);
    setIsStreaming(true);
    const controller = new AbortController();
    abortControllerRef.current = controller;

    let targetConversationId = activeConversationId;
    try {
      if (!targetConversationId) {
        const created = await tutorApi.createConversation({
          course_id: selectedCourseId,
          tutor_mode: tutorMode,
        });
        targetConversationId = created.id;
        setActiveConversationId(created.id);
        setConversations((prev) => [created, ...prev]);
      }

      setInputMessage("");
      setStreamingDraft({
        question,
        answer: "",
        citations: [],
        grounded: true,
      });

      await tutorApi.streamMessage(
        targetConversationId,
        {
          message: question,
          document_ids:
            selectedDocIds.length > 0 ? selectedDocIds : undefined,
          tutor_mode: tutorMode,
        },
        {
          onCitations: (citations, grounded) => {
            setStreamingDraft((prev) =>
              prev ? { ...prev, citations, grounded } : prev
            );
          },
          onDelta: (text) => {
            setStreamingDraft((prev) =>
              prev ? { ...prev, answer: prev.answer + text } : prev
            );
          },
          onDone: (donePayload) => {
            setMessages((prev) => [
              ...prev,
              donePayload.user_message,
              donePayload.assistant_message,
            ]);
            setConversations((prev) =>
              prev.map((c) =>
                c.id === donePayload.conversation_id
                  ? {
                      ...c,
                      title: donePayload.conversation_title,
                      message_count: c.message_count + 2,
                    }
                  : c
              )
            );
            setStreamingDraft(null);
          },
        },
        controller.signal
      );
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") {
        setStreamingDraft(null);
      } else {
        setErrorMessage(
          error instanceof ApiClientError
            ? error.detail
            : "Couldn't get an answer right now. Please try again."
        );
        setStreamingDraft(null);
        setInputMessage(question);
      }
    } finally {
      setIsStreaming(false);
      abortControllerRef.current = null;
    }
  };

  const activeCourse =
    courses.find((c) => c.id === selectedCourseId) || null;

  if (isCoursesLoading) {
    return (
      <div className="flex flex-col items-center justify-center rounded-xl border border-slate-200 bg-white py-20 text-slate-500">
        <Loader2 className="h-6 w-6 animate-spin text-indigo-600 mb-3" />
        <p className="text-sm font-medium">Loading your Study Assistant...</p>
      </div>
    );
  }

  if (courses.length === 0) {
    return (
      <EmptyState
        icon={BookOpen}
        title="Create a course to get started"
        description="Your Study Assistant answers questions using your uploaded course materials. Create a course and upload files in Study Library first."
        action={
          <Link href="/courses">
            <Button variant="primary" size="md">
              Go to My Courses
            </Button>
          </Link>
        }
      />
    );
  }

  return (
    <div className="flex flex-col h-[calc(100vh-8.5rem)] min-h-[580px] gap-4 pb-2">
      {/* Top Context Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white border border-slate-200/90 rounded-xl p-3.5 shadow-xs">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-xs">
            <Sparkles className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base font-semibold text-slate-900">
                Study Assistant
              </h2>
              <Badge variant="primary" size="sm">
                Course-Based Answers
              </Badge>
            </div>
            <p className="text-xs text-slate-500">
              Clear explanations with references to your notes and slides
            </p>
          </div>
        </div>

        {/* Course & Mode Selectors */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <select
              aria-label="Select course"
              value={selectedCourseId}
              disabled={isStreaming}
              onChange={(e) => {
                setSources(null);
                setMessages([]);
                setActiveConversationId(null);
                setSelectedCourseId(e.target.value);
              }}
              className="appearance-none h-8.5 rounded-lg border border-slate-300 bg-white pl-3 pr-8 text-xs font-semibold text-slate-800 shadow-2xs hover:border-slate-400 focus:outline-hidden focus:ring-2 focus:ring-indigo-500 cursor-pointer"
            >
              {courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.code}: {c.title}
                </option>
              ))}
            </select>
            <ChevronDown className="absolute right-2.5 top-2.5 h-3.5 w-3.5 text-slate-400 pointer-events-none" />
          </div>

          <div className="flex items-center rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs">
            {(
              [
                { key: "socratic", label: "Socratic" },
                { key: "detailed", label: "Detailed" },
                { key: "exam", label: "Exam Prep" },
              ] as const
            ).map((modeOption) => (
              <button
                key={modeOption.key}
                type="button"
                disabled={isStreaming}
                onClick={() => setTutorMode(modeOption.key)}
                className={`px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer ${
                  tutorMode === modeOption.key
                    ? "bg-white text-indigo-700 shadow-xs font-semibold"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {modeOption.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Mobile Sidebar Toggle */}
      <div className="flex lg:hidden items-center justify-between gap-2">
        <Button
          variant="outline"
          size="sm"
          onClick={() => setShowMobileSidebar((prev) => !prev)}
        >
          {showMobileSidebar ? "Hide Chats & Materials" : "Chats & Materials"}
        </Button>
        {sources && (
          <span className="text-xs text-slate-500">
            {sources.embedded_documents}/{sources.total_documents} ready
          </span>
        )}
      </div>

      {/* Main Workspace Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-4 gap-4 flex-1 min-h-0">
        {/* Left Sidebar: Conversations + Grounding Sources */}
        <div
          className={`${
            showMobileSidebar ? "flex" : "hidden"
          } lg:flex flex-col gap-3 min-h-0`}
        >
          <ConversationList
            conversations={conversations}
            activeConversationId={activeConversationId}
            onSelect={(id) => void handleSelectConversation(id)}
            onNewChat={() => void handleNewChat()}
            onDelete={(id) => void handleDeleteConversation(id)}
            isBusy={isStreaming || isConversationLoading}
          />
          <div className="flex-1 min-h-0">
            <SourcesPanel
              sources={sources}
              isLoading={sources === null && Boolean(selectedCourseId)}
              selectedDocumentIds={selectedDocIds}
              onToggleDocument={handleToggleDocument}
              onGenerateEmbeddings={() => void handleGenerateEmbeddings()}
              isEmbedding={isEmbeddingCourse}
            />
          </div>
        </div>

        {/* Right Chat Workspace */}
        <div className="lg:col-span-3 flex flex-col rounded-xl border border-slate-200/90 bg-white shadow-xs overflow-hidden min-h-0">
          {errorMessage && (
            <div
              role="alert"
              className="mx-4 mt-3 flex items-start justify-between gap-2.5 rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800"
            >
              <div className="flex items-start gap-2">
                <AlertCircle className="h-4 w-4 text-rose-600 shrink-0 mt-0.5" />
                <span>{errorMessage}</span>
              </div>
              <button
                type="button"
                onClick={() => setErrorMessage(null)}
                className="font-semibold text-rose-700 hover:text-rose-900 cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          )}

          {/* Conversation Viewport */}
          <div className="flex-1 overflow-y-auto p-5 space-y-5">
            {isConversationLoading ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-500 gap-2">
                <Loader2 className="h-4 w-4 animate-spin text-indigo-600" />
                <span>Loading conversation history...</span>
              </div>
            ) : messages.length === 0 && !streamingDraft ? (
              <div className="h-full flex flex-col justify-center items-center">
                <div className="max-w-xl text-center space-y-4">
                  <div className="inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600 ring-8 ring-indigo-50/50">
                    <Sparkles className="h-7 w-7" />
                  </div>

                  <div className="space-y-1.5">
                    <h3 className="text-lg font-bold text-slate-900 tracking-tight">
                      Ask about {activeCourse?.code}: {activeCourse?.title}
                    </h3>
                    <p className="text-sm text-slate-500 leading-relaxed">
                      Every answer is built from your uploaded course materials
                      and links back to the exact pages or slides.
                    </p>
                  </div>

                  <div className="space-y-2 pt-2 text-left">
                    <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider block">
                      Starter questions:
                    </span>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {SUGGESTED_PROMPTS.map((promptText, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => setInputMessage(promptText)}
                          className="p-3 rounded-lg border border-slate-200 bg-slate-50/60 hover:bg-indigo-50/50 hover:border-indigo-200 text-left transition-colors cursor-pointer group"
                        >
                          <p className="text-xs text-slate-700 font-medium line-clamp-2 leading-relaxed group-hover:text-indigo-900">
                            {promptText}
                          </p>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <>
                {messages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`flex ${
                      msg.role === "user" ? "justify-end" : "justify-start"
                    }`}
                  >
                    <div
                      className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                        msg.role === "user"
                          ? "bg-indigo-600 text-white shadow-xs"
                          : "bg-slate-50 border border-slate-200/90 text-slate-800"
                      }`}
                    >
                      {msg.role === "assistant" && !msg.grounded && (
                        <div className="mb-2 inline-flex items-center gap-1.5 rounded-md bg-amber-100/80 px-2 py-0.5 text-[11px] font-semibold text-amber-900">
                          <AlertTriangle className="h-3 w-3 text-amber-700" />
                          <span>Couldn&apos;t find enough info in your materials</span>
                        </div>
                      )}

                      <div className="whitespace-pre-wrap">{msg.content}</div>

                      {msg.role === "assistant" && (
                        <CitationCards citations={msg.citations} />
                      )}
                    </div>
                  </div>
                ))}

                {streamingDraft && (
                  <>
                    <div className="flex justify-end">
                      <div className="max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed bg-indigo-600 text-white shadow-xs">
                        <div className="whitespace-pre-wrap">
                          {streamingDraft.question}
                        </div>
                      </div>
                    </div>

                    <div className="flex justify-start">
                      <div className="max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed bg-slate-50 border border-slate-200/90 text-slate-800">
                        {!streamingDraft.grounded && (
                          <div className="mb-2 inline-flex items-center gap-1.5 rounded-md bg-amber-100/80 px-2 py-0.5 text-[11px] font-semibold text-amber-900">
                            <AlertTriangle className="h-3 w-3 text-amber-700" />
                            <span>Couldn&apos;t find enough info in your materials</span>
                          </div>
                        )}

                        <div className="whitespace-pre-wrap">
                          {streamingDraft.answer || (
                            <span className="inline-flex items-center gap-2 text-xs text-slate-500">
                              <Loader2 className="h-3.5 w-3.5 animate-spin text-indigo-600" />
                              Searching course materials and generating answer...
                            </span>
                          )}
                        </div>

                        <CitationCards citations={streamingDraft.citations} />
                      </div>
                    </div>
                  </>
                )}

                <div ref={messagesEndRef} />
              </>
            )}
          </div>

          {/* Chat Input Bar */}
          <form
            onSubmit={handleSendMessage}
            className="border-t border-slate-200 p-4 bg-slate-50/70"
          >
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={inputMessage}
                disabled={isStreaming}
                onChange={(e) => setInputMessage(e.target.value)}
                placeholder={`Ask a question about ${
                  activeCourse?.code || "your course"
                }...`}
                className="flex-1 h-10 rounded-lg border border-slate-300 bg-white px-3.5 text-sm text-slate-800 placeholder:text-slate-400 focus:outline-hidden focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 disabled:bg-slate-100"
              />

              {isStreaming ? (
                <Button
                  type="button"
                  variant="outline"
                  size="md"
                  onClick={handleStopStreaming}
                  icon={<Square className="h-3.5 w-3.5 fill-current" />}
                >
                  Stop
                </Button>
              ) : (
                <Button
                  type="submit"
                  variant="primary"
                  size="md"
                  disabled={!inputMessage.trim()}
                  icon={<Send className="h-4 w-4" />}
                >
                  Send
                </Button>
              )}
            </div>

            <div className="mt-2 flex items-center justify-between text-[11px] text-slate-400 px-1">
              <span>
                Mode: <strong className="text-slate-600">{tutorMode}</strong>
                {selectedDocIds.length > 0
                  ? ` • ${selectedDocIds.length} doc filter active`
                  : ""}
              </span>
              <span>Answers reference your uploaded course materials</span>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
