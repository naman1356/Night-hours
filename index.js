import { Server } from 'socket.io'
import http from 'http'

const httpServer = http.createServer()
const io = new Server(httpServer, {
  cors: { origin: '*', methods: ['GET', 'POST'] }
})

const rooms = new Map()
const pendingCandidates = new Map()

io.on('connection', (socket) => {
  console.log(`Client connected: ${socket.id}`)

  socket.on('join-room', ({ roomId, role, offer }) => {
    socket.join(roomId)
    
    if (!rooms.has(roomId)) {
      rooms.set(roomId, { host: null, viewers: new Set(), offer: null })
    }
    const room = rooms.get(roomId)

    if (role === 'host') {
      room.host = socket.id
      room.offer = offer
      console.log(`Host joined room: ${roomId}`)
      
      if (pendingCandidates.has(roomId)) {
        pendingCandidates.get(roomId).forEach(candidate => {
          socket.emit('candidate', candidate)
        })
        pendingCandidates.delete(roomId)
      }
    } else {
      room.viewers.add(socket.id)
      console.log(`Viewer joined room: ${roomId} (${room.viewers.size} viewers)`)
      
      if (room.offer) {
        socket.emit('offer', { offer: room.offer })
      }
    }

    socket.emit('room-joined', { 
      roomId, 
      role, 
      isHost: role === 'host',
      viewerCount: room.viewers.size 
    })
  })

  socket.on('offer', ({ roomId, offer }) => {
    const room = rooms.get(roomId)
    if (room) {
      room.offer = offer
      socket.to(roomId).emit('offer', { offer })
    }
  })

  socket.on('answer', ({ roomId, answer }) => {
    socket.to(roomId).emit('answer', { answer })
  })

  socket.on('candidate', ({ roomId, candidate }) => {
    const room = rooms.get(roomId)
    if (room && room.host) {
      io.to(room.host).emit('candidate', { candidate })
    } else if (room) {
      if (!pendingCandidates.has(roomId)) {
        pendingCandidates.set(roomId, [])
      }
      pendingCandidates.get(roomId).push({ candidate })
    }
  })

  socket.on('disconnect', () => {
    console.log(`Client disconnected: ${socket.id}`)
    rooms.forEach((room, roomId) => {
      if (room.host === socket.id) {
        io.to(roomId).emit('host-disconnected')
        rooms.delete(roomId)
        pendingCandidates.delete(roomId)
      } else if (room.viewers.has(socket.id)) {
        room.viewers.delete(socket.id)
        io.to(roomId).emit('viewer-count', { count: room.viewers.size })
      }
    })
  })
})

const PORT = process.env.PORT || 3001
httpServer.listen(PORT, () => {
  console.log(`Signaling server running on port ${PORT}`)
})