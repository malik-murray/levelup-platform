import socket
_orig_connect = socket.socket.connect
_orig_connect_ex = socket.socket.connect_ex
def guarded(fn):
    def go(self, address):
        if self.family in (socket.AF_INET, socket.AF_INET6):
            raise OSError("Network disabled during testing")
        return fn(self, address)
    return go
socket.socket.connect = guarded(_orig_connect)
socket.socket.connect_ex = guarded(_orig_connect_ex)
