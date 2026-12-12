package com.class2life.entity.live;

public enum SessionStatus {
    SCHEDULED,
    ONGOING,
    COMPLETED;   // ← the semicolon ends the constant list so methods can follow

    // Only SCHEDULED -> ONGOING -> COMPLETED; no skipping, no going back, COMPLETED is final.
    // Same status again (ONGOING -> ONGOING) is also refused.
    public boolean canMoveTo(SessionStatus next) {
        return switch (this) {
            case SCHEDULED -> next == ONGOING;
            case ONGOING -> next == COMPLETED;
            case COMPLETED -> false;
        };
    }
}