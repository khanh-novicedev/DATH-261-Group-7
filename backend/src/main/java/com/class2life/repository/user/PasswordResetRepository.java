package com.class2life.repository.user;

import com.class2life.entity.user.PasswordReset;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;

import java.util.List;
import java.util.UUID;

public interface PasswordResetRepository extends JpaRepository<PasswordReset, UUID> {
    // Lock in a stable order even if two different links for the same user arrive together.
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("""
            select r from PasswordReset r where r.usedAt is null and r.user.id in
                (select t.user.id from PasswordReset t where t.tokenHash = :tokenHash and t.usedAt is null)
            order by r.id
            """)
    List<PasswordReset> lockUnusedByTokenHash(String tokenHash);

    boolean existsByUserIdAndUsedAtIsNotNull(UUID userId);
}
