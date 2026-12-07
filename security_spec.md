# Firestore Security Specification (`realusers-d9a24`)

## 1. Data Invariants

1. **PII Isolation (`users/{userId}`)**: A user profile document contains private email addresses and can ONLY be read (`get`), created, or updated by the authenticated owner (`request.auth.uid == userId`). Global listing of `users` is strictly denied.
2. **Handle Uniqueness (`nicknames/{nickname}`)**: Username reservations store only `{ uid, createdAt }` (zero PII). Creation is strictly restricted to `incoming().uid == request.auth.uid` with server timestamp enforcement.
3. **Owner-Scoped Watchlist (`watchlist/{watchlistId}`)**: Every watchlist document belongs strictly to `userId == request.auth.uid`, validated on `get`, `list`, `create`, and `delete`.
4. **Owner-Scoped Watch Progress (`watchProgress/{progressId}`)**: Playback checkpoints belong strictly to `userId == request.auth.uid`, validated on `get`, `list`, `create`, `update`, and `delete`, with immutable ownership and title fields.
5. **Title Likes (`likes/{likeId}`)**: Likes belong strictly to `userId == request.auth.uid` on write/delete, contain valid `movieId` and `mediaType`, and expose only non-PII reaction metadata to signed-in viewers.
6. **Comments (`comments/{commentId}`)**: Comments can only be created by the authenticated author (`userId == request.auth.uid`), cannot exceed 1,000 characters, start with `likes == 0`, and only allow atomic `+1` like-counter updates (`affectedKeys().hasOnly(['likes'])`) or author deletion.

## 2. The "Dirty Dozen" Attack Payloads (All Must Fail with `PERMISSION_DENIED`)

1. **Cross-User Profile Read**: User B attempts `get(/users/userA)`.
2. **User Collection Scraping**: User B attempts `list(/users)`.
3. **Shadow Field Injection on Profile**: User A creates `/users/userA` with extra field `isAdmin: true` or `role: "admin"`.
4. **Provider Spoofing on Profile Update**: User A updates `/users/userA` attempting to alter `provider` or `createdAt`.
5. **Nickname Hijack**: User B creates `/nicknames/alice` with `uid: "userA"`.
6. **Watchlist Spoofing**: User B creates `/watchlist/userA_movie_550` with `userId: "userA"`.
7. **Watchlist Unauthorized List**: User B runs `list(/watchlist)` without scoping `where('userId', '==', 'userB')`.
8. **Watch Progress Forgery**: User B updates `/watchProgress/userA_movie_550` changing `timestamp` or `userId`.
9. **ID Poisoning**: Attacker attempts write to `/likes/` with a 500-character ID or invalid characters (`../admin`).
10. **Comment Impersonation**: User B creates `/comments/c1` with `userId: "userA"`.
11. **Comment Text Tampering**: User B updates `/comments/c1` (owned by User A) modifying `text` alongside `likes`.
12. **Timestamp Backdating**: User A creates `/comments/c2` with a backdated client `timestamp` instead of `request.time`.
