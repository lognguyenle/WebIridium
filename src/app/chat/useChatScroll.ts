import { useCallback, useEffect, useLayoutEffect, useRef } from "react";
import type { Message } from "./types";

export interface UseChatScrollOptions {
  messages: Message[];
  visible: boolean;
  activeConversationId?: string;
}

export const useChatScroll = ({
  messages,
  visible,
  activeConversationId,
}: UseChatScrollOptions) => {
  const messagesRef = useRef<HTMLDivElement | null>(null);
  const visibleRef = useRef(visible);
  const prevVisibleRef = useRef(visible);
  const savedScrollTopRef = useRef<number | null>(null);
  const conversationScrollPositionsRef = useRef<Map<string, number>>(new Map());
  const pendingScrollToResponseRef = useRef(false);
  const lastHandledCompletedIdRef = useRef<string | null>(null);
  const isRestoringScrollRef = useRef(false);
  const openAtBottomRef = useRef(false);

  useEffect(() => {
    visibleRef.current = visible;
  }, [visible]);

  const scrollToLastResponseTop = useCallback(
    (smooth = true) => {
      const el = messagesRef.current;
      if (!el) return;
      requestAnimationFrame(() => {
        const lastMessageEl = el.lastElementChild;
        if (lastMessageEl) {
          const targetTop = lastMessageEl.getBoundingClientRect().top;
          const containerTop = el.getBoundingClientRect().top;
          const scrollTop = targetTop - containerTop + el.scrollTop;
          if (smooth && el.scrollTo) {
            el.scrollTo({ top: scrollTop, behavior: "smooth" });
          } else if (el.scrollTo) {
            el.scrollTo({ top: scrollTop, behavior: "instant" });
          } else {
            el.scrollTop = scrollTop;
          }
          savedScrollTopRef.current = scrollTop;
          const currentConvKey = activeConversationId ?? "__active__";
          conversationScrollPositionsRef.current.set(currentConvKey, scrollTop);
        }
      });
    },
    [activeConversationId],
  );

  const handleScroll = (e: React.UIEvent<HTMLDivElement>) => {
    if (!visibleRef.current || isRestoringScrollRef.current) return;
    const top = e.currentTarget.scrollTop;
    if (top > 0 || messages.length === 0) {
      savedScrollTopRef.current = top;
      const currentConvKey = activeConversationId ?? "__active__";
      conversationScrollPositionsRef.current.set(currentConvKey, top);
    }
  };

  const resetScroll = () => {
    lastHandledCompletedIdRef.current = null;
    savedScrollTopRef.current = 0;
    if (messagesRef.current) {
      messagesRef.current.scrollTop = 0;
    }
  };

  /** Call before loading a saved conversation so it opens at its end. */
  const openAtBottom = () => {
    openAtBottomRef.current = true;
  };

  // Runs before paint, so a loaded conversation is shown at its end straight
  // away instead of scrolling down from the top.
  useLayoutEffect(() => {
    if (!openAtBottomRef.current) return;
    const el = messagesRef.current;
    const lastMessage = messages[messages.length - 1];
    if (!el || !lastMessage) return;
    openAtBottomRef.current = false;
    // Mark the last reply as handled so the effect below doesn't scroll again
    lastHandledCompletedIdRef.current = lastMessage.id;
    // "instant" overrides the container's CSS scroll-behavior: smooth
    if (el.scrollTo) el.scrollTo({ top: el.scrollHeight, behavior: "instant" });
    else el.scrollTop = el.scrollHeight;
    savedScrollTopRef.current = el.scrollTop;
    conversationScrollPositionsRef.current.set(
      activeConversationId ?? "__active__",
      el.scrollTop,
    );
  }, [messages, activeConversationId]);

  useEffect(() => {
    const el = messagesRef.current;
    if (!el) return;

    const lastMessage = messages[messages.length - 1];
    if (!lastMessage) return;

    if (!visibleRef.current) {
      if (lastMessage.role === "llm" && !lastMessage.thinking) {
        pendingScrollToResponseRef.current = true;
      }
      return;
    }

    if (lastMessage.role === "llm" && !lastMessage.thinking) {
      if (lastHandledCompletedIdRef.current !== lastMessage.id) {
        lastHandledCompletedIdRef.current = lastMessage.id;
        scrollToLastResponseTop(true);
      }
    } else if (lastMessage.thinking) {
      el.scrollTop = el.scrollHeight;
      savedScrollTopRef.current = el.scrollHeight;
      const currentConvKey = activeConversationId ?? "__active__";
      conversationScrollPositionsRef.current.set(
        currentConvKey,
        el.scrollHeight,
      );
    }
  }, [messages, activeConversationId, scrollToLastResponseTop]);

  useEffect(() => {
    const wasVisible = prevVisibleRef.current;
    prevVisibleRef.current = visible;

    if (!wasVisible && visible) {
      const el = messagesRef.current;
      if (!el) return;

      if (pendingScrollToResponseRef.current) {
        pendingScrollToResponseRef.current = false;
        scrollToLastResponseTop(false);
        return;
      }

      const currentConvKey = activeConversationId ?? "__active__";
      const savedPos =
        conversationScrollPositionsRef.current.get(currentConvKey) ??
        savedScrollTopRef.current;

      if (savedPos !== null && savedPos !== undefined && savedPos > 0) {
        isRestoringScrollRef.current = true;
        const restore = () => {
          if (el) {
            if (el.scrollTo) {
              el.scrollTo({ top: savedPos, behavior: "instant" });
            }
            el.scrollTop = savedPos;
          }
        };

        restore();
        requestAnimationFrame(() => {
          restore();
          setTimeout(() => {
            restore();
            isRestoringScrollRef.current = false;
          }, 50);
        });
      }
    }
  }, [visible, activeConversationId, scrollToLastResponseTop]);

  return {
    messagesRef,
    handleScroll,
    scrollToLastResponseTop,
    resetScroll,
    openAtBottom,
  };
};

export default useChatScroll;
