// Linux equivalents of the two Apple framework calls in Reader.
#include <lzma.h>
#include <openssl/sha.h>

static inline void soong_sha256(const uint8_t *bytes, size_t length, uint8_t *digest) {
    SHA256(bytes, length, digest);
}

static inline size_t soong_unxz(const uint8_t *bytes, size_t size, uint8_t *out, size_t cap) {
    uint64_t memory = 64 * 1024 * 1024;
    size_t src = 0, dst = 0;
    lzma_ret result = lzma_stream_buffer_decode(&memory, 0, NULL, bytes, &src, size, out, &dst, cap);
    return result == LZMA_OK && src == size ? dst : 0;
}
