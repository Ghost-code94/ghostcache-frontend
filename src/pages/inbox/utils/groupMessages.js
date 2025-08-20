export function groupMessagesByPartner(mergedMessages, user) {
    const map = new Map();
    for (const msg of mergedMessages) {
      let partnerId, partnerName, partnerAvatarUrl;
      if (msg.senderId === user.id) {
        partnerId = msg.receiverId;
        partnerName = msg.recipientName || msg.recipientEmail || 'Unknown';
        partnerAvatarUrl = msg.recipientAvatarUrl;
      } else {
        partnerId = msg.senderId;
        partnerName = msg.senderName || msg.senderEmail || 'Unknown';
        partnerAvatarUrl = msg.senderAvatarUrl;
      }
      if (!partnerId) continue;
      const key = String(partnerId);
      if (!map.has(key)) {
        map.set(key, {
          userId: partnerId,
          avatarUrl: partnerAvatarUrl,
          username: partnerName,
          messages: [msg],
        });
      } else {
        map.get(key).messages.push(msg);
      }
    }
    // sort within each group oldest → newest
    for (const group of map.values()) {
      group.messages.sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));
    }
    // sort groups by most recent message desc
    return Array.from(map.values()).sort(
      (a, b) =>
        new Date(b.messages[b.messages.length - 1].timestamp) -
        new Date(a.messages[a.messages.length - 1].timestamp)
    );
  }
  