# Architecture
Simulator (every 2.5s) -> creates ball with increasing seq -> saves to data.json -> broadcasts to WebSocket clients of match demo -> AI commentary runs async after broadcast.

Client -> Express API (auth, predictions, chat, ask)
Client -> WebSocket /ws?matchId=demo&since=lastSeq

## Reconnect replay
Client stores lastSeq. On reconnect it sends since=lastSeq.
Server adds socket to hub with a queue, sends all balls seq>since in order from storage, then flushes queued live balls. This prevents missed or out-of-order balls.

## Data model
users(id,email,name,role,passwordHash)
balls(seq,matchId,innings,over,ball,runs,wicket,extra,legal,batter,bowler,commentary)
predictions(userId,matchId,innings,over,bucket,points) unique per user+innings+over
chat(userId,matchId,text,createdAt)
Storage is a JSON file for simple single-instance deployment; schema maps directly to Postgres tables.

## AI grounding
Stats are computed from stored balls first. LLM receives only those facts, temperature 0, and must refuse if facts cannot answer. Commentary uses only that ball's data.

## Trade-offs / scale
Single instance is simple and fast for demo. At 100k fans, first bottleneck is WebSocket fan-out and memory on one hub. Next step: Redis pub/sub across instances, stringify once (already done), sticky sessions, Postgres, and separate simulator service.