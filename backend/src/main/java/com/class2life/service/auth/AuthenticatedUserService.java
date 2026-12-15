package com.class2life.service.auth;

import com.class2life.entity.user.User;
import com.class2life.entity.user.UserStatus;
import com.class2life.exception.ApiException;
import com.class2life.exception.ErrorCode;
import com.class2life.repository.user.UserRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@RequiredArgsConstructor
public class AuthenticatedUserService {
    private final UserRepository userRepository;

    // A signed token can outlive an account suspension. Check the current database state.
    @Transactional(readOnly = true)
    public User requireActive() {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth == null || !auth.isAuthenticated() || auth.getName() == null || "anonymousUser".equals(auth.getName()))
            throw new ApiException(ErrorCode.UNAUTHORIZED);
        User user = userRepository.findByEmail(auth.getName())
                .orElseThrow(() -> new ApiException(ErrorCode.UNAUTHORIZED));
        if (user.getStatus() == UserStatus.SUSPENDED)
            throw new ApiException(ErrorCode.ACCOUNT_SUSPENDED, "Account is suspended");
        return user;
    }
}
