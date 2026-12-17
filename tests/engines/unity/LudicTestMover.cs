using Ludic;
using UnityEngine;

public class LudicTestMover : MonoBehaviour
{
    private void Update()
    {
        transform.position += Vector3.right * (LudicBridge.Instance.GetParam("moveSpeed", -1f) / 100f * Time.deltaTime);
    }
}
